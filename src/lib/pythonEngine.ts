/* eslint-disable @typescript-eslint/no-explicit-any */
// The Python engine of a Python room: loads Pyodide, installs the Packages
// tab, runs main.py in a fresh namespace, evaluates Console input, and hands
// output to `io`. It normally runs inside a Web Worker (see
// PYTHON_WORKER_SOURCE in sandbox.ts), so a busy program never blocks the
// page and Stop is just `worker.terminate()`; for programs that need the
// page itself (`from js import document`) or a blocking input() where the
// browser lacks JS Promise Integration, the same engine runs in the sandbox
// document instead.
//
// Embedded into those documents via `.toString()`, like serializeForBridge:
// it must stay self-contained -- everything it uses comes from its
// arguments or from globals that exist in both a worker and a page.
//
// io: out(line) err(line) info(text) failure(text) plot(base64, scale)
//     status(state, text) state('preparing' | 'executing' | 'idle')
//     replResult(repr) replError(text) ask(question) -> Promise<string|null>
//     (worker, via JSPI) or askSync(question) -> string|null (page)
// config: indexURL, plots, inputMode ('jspi' | 'prompt'), loadPyodide() ->
//     Promise<loadPyodide function>
// helpers: parseRequirements, cleanPythonTraceback
export function pythonEngine(io: any, config: any, helpers: any) {
  var parseRequirements = helpers.parseRequirements;
  var cleanPythonTraceback = helpers.cleanPythonTraceback;
  var g: any = globalThis;

  // stdout/stderr arrive as raw bytes; lines are handed on whole so print()
  // maps to one Console row. A partial line (print(..., end='')) waits for
  // its newline or the end of the run.
  function lineWriter(emit: (line: string) => void) {
    var decoder = new TextDecoder();
    var pending = '';
    return {
      write: function (buffer: Uint8Array) {
        pending += decoder.decode(buffer, { stream: true });
        var nl;
        while ((nl = pending.indexOf('\n')) !== -1) {
          emit(pending.slice(0, nl));
          pending = pending.slice(nl + 1);
        }
        return buffer.length;
      },
      takePending: function () {
        var p = pending;
        pending = '';
        return p;
      },
      flush: function () {
        if (pending) emit(this.takePending());
      },
    };
  }
  var stdout = lineWriter(function (line) {
    io.out(line);
  });
  var stderr = lineWriter(function (line) {
    io.err(line);
  });
  var silent = { batched: function () {} };

  var pyodide: any = null;
  var loading: any = null;
  var micropip: any = null;
  var installed: Record<string, boolean> = {};
  var lastNamespace: any = null;

  function runQuietly(code: string) {
    try {
      pyodide.runPython(code);
    } catch (e) {
      // Best effort (plots, buffering): never hide the program's own result.
    }
  }

  // Python buffers a line printed without a newline; push it to the writers.
  function flushAll() {
    runQuietly('import sys\nsys.stdout.flush()\nsys.stderr.flush()');
    stdout.flush();
    stderr.flush();
  }

  function ensurePython() {
    if (!loading) {
      loading = config
        .loadPyodide()
        .then(function (loadPyodide: any) {
          return loadPyodide({ indexURL: config.indexURL, stdout: function () {}, stderr: function () {} });
        })
        .then(function (py: any) {
          pyodide = py;
          // matplotlib: plt.show() hands PNGs to __csPlot (see pythonPlots.ts).
          g.__csPlot = function (base64: string, scale: number) {
            stdout.flush();
            stderr.flush();
            io.plot(base64, scale);
          };
          try {
            py.FS.mkdirTree(config.plots.dir);
            py.FS.writeFile(config.plots.dir + '/' + config.plots.module + '.py', config.plots.source);
            py.runPython(config.plots.setup);
          } catch (e) {
            // Plots won't render, but everything else still works.
          }
          // Line-buffered like a terminal, so output isn't held in 8 KB blocks.
          runQuietly('import sys\nsys.stdout.reconfigure(line_buffering=True)\nsys.stderr.reconfigure(line_buffering=True)');
          if (config.inputMode === 'jspi') {
            // input() in a worker: suspend Python (JS Promise Integration)
            // until the page answers. Whatever was printed without a newline
            // is part of the question, as in a terminal.
            g.__csAsk = function (prompt: string) {
              var question = stdout.takePending() + prompt;
              return io.ask(question).then(function (answer: string | null) {
                if (answer !== null && answer !== undefined) io.out(question + answer);
                return answer === undefined ? null : answer;
              });
            };
            py.runPython(
              [
                'import builtins as __cs_builtins',
                'def __cs_input(prompt=""):',
                '    import sys, js',
                '    from pyodide.ffi import run_sync',
                '    sys.stdout.flush()',
                '    answer = run_sync(js.__csAsk(str(prompt)))',
                '    if answer is None:',
                '        raise EOFError("input() was cancelled")',
                '    return answer',
                '__cs_builtins.input = __cs_input',
              ].join('\n'),
            );
          } else {
            py.setStdin({
              stdin: function () {
                var question = stdout.takePending();
                var answer = io.askSync(question || 'input()');
                if (answer === null || answer === undefined) return null;
                io.out(question + answer);
                return answer + '\n';
              },
            });
          }
          return py;
        });
      // A failed load is retried on the next Run rather than cached.
      loading.catch(function () {
        loading = null;
      });
    }
    return loading;
  }

  async function installPackages(requirements: string) {
    var reqs = parseRequirements(requirements);
    reqs.skipped.forEach(function (line: string) {
      io.err('Skipped "' + line + '" in requirements.txt: pip options don\'t apply in the browser.');
    });
    var missing = reqs.packages.filter(function (p: string) {
      return !installed[p];
    });
    if (!missing.length) return true;
    io.status('installing', 'Installing ' + missing.join(', ') + '…');
    io.info('Installing ' + missing.join(', ') + '…');
    // micropip prints "Loading numpy" / "Loaded numpy"; that's installer
    // chatter, not the program's output.
    pyodide.setStdout(silent);
    pyodide.setStderr(silent);
    try {
      if (!micropip) {
        await pyodide.loadPackage('micropip', { messageCallback: function () {}, errorCallback: function () {} });
        micropip = pyodide.pyimport('micropip');
      }
    } catch (e) {
      io.status('error', 'Packages could not be installed');
      io.failure('The package installer could not load. Check your connection and press Run again.');
      return false;
    }
    var failed: string[] = [];
    for (var i = 0; i < missing.length; i++) {
      try {
        await micropip.install(missing[i]);
        installed[missing[i]] = true;
      } catch (e: any) {
        var reason = String(e && e.message ? e.message : e).trim().split('\n').pop();
        failed.push('  ' + missing[i] + ': ' + reason);
      }
    }
    if (failed.length) {
      io.status('error', 'Some packages could not be installed');
      io.failure(
        'Could not install:\n' +
          failed.join('\n') +
          '\n\nIn the browser you can use the packages Pyodide ships (numpy, pandas, matplotlib, scipy, ' +
          'scikit-learn, …) and pure-Python packages from PyPI. Check the spelling in the Packages tab and Run again.',
      );
      return false;
    }
    try {
      var versions = pyodide.runPython(
        'import micropip as __cs_m\n", ".join(f"{p.name} {p.version}" for p in __cs_m.list().values())',
      );
      var normalize = function (name: string) {
        return name.toLowerCase().replace(/[_.]+/g, '-');
      };
      var wanted = missing.map(function (p: string) {
        return normalize(p.split(/[<>=!~[;\s]/)[0]);
      });
      var shown = versions.split(', ').filter(function (entry: string) {
        return wanted.indexOf(normalize(entry.split(' ')[0])) !== -1;
      });
      io.info('Installed ' + (shown.length ? shown.join(', ') : missing.join(', ')));
    } catch (e) {
      io.info('Installed ' + missing.join(', '));
    }
    return true;
  }

  async function run(code: string, requirements: string) {
    io.state('preparing');
    var started = Date.now();
    try {
      if (!pyodide) io.status('loading', 'Loading Python…');
      try {
        await ensurePython();
      } catch (e: any) {
        io.status('error', 'Python could not load');
        io.failure('Python could not load (' + (e && e.message ? e.message : e) + '). Check your connection and press Run again.');
        return;
      }
      if (!(await installPackages(requirements))) return;
      pyodide.setStdout(stdout);
      pyodide.setStderr(stderr);
      if (lastNamespace) lastNamespace.destroy();
      lastNamespace = pyodide.globals.get('dict')();
      lastNamespace.set('__name__', '__main__');
      runQuietly(config.plots.reset);
      io.status('running', 'Running main.py…');
      io.state('executing');
      try {
        await pyodide.runPythonAsync(code, { globals: lastNamespace, filename: 'main.py' });
        runQuietly(config.plots.showRemaining);
        flushAll();
        io.status('done', 'Finished in ' + ((Date.now() - started) / 1000).toFixed(1) + ' s');
      } catch (e: any) {
        flushAll();
        io.status('error', 'Stopped with an error');
        io.failure(cleanPythonTraceback(e && e.message ? e.message : String(e)));
        // Figures drawn before the error still show, after the traceback.
        runQuietly(config.plots.showRemaining);
      }
    } finally {
      io.state('idle');
    }
  }

  // Console input, evaluated in the namespace main.py last ran in (like
  // `python -i`). Queued so two quick entries run in order.
  var replQueue: Promise<void> = Promise.resolve();
  function repl(code: string) {
    if (!lastNamespace) {
      io.replError('Press Run first -- the Python console starts when main.py runs.');
      return;
    }
    replQueue = replQueue.then(async function () {
      try {
        pyodide.globals.set('__cs_src', code);
        pyodide.globals.set('__cs_ns', lastNamespace);
        var shown = await pyodide.runPythonAsync(
          'from pyodide.code import eval_code_async as __cs_eval\n' +
            '__cs_value = await __cs_eval(__cs_src, __cs_ns, filename="<console>")\n' +
            'None if __cs_value is None else repr(__cs_value)',
        );
        flushAll();
        if (shown !== undefined && shown !== null) io.replResult(shown);
      } catch (e: any) {
        flushAll();
        io.replError(cleanPythonTraceback(e && e.message ? e.message : String(e)));
      }
    });
  }

  return {
    warm: function () {
      return ensurePython();
    },
    run: run,
    repl: repl,
  };
}
