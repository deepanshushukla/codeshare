// A matplotlib backend for Python rooms. Written into Pyodide's filesystem
// and selected with MPLBACKEND, so it's only imported when the program
// imports matplotlib (which must be listed in the Packages tab). plt.show()
// renders every open figure to a PNG and hands it to `window.__csPlot` in the
// sandboxed document, which places it in the Output pane in order with the
// printed text. `show_remaining()` runs after main.py, so figures that were
// drawn but never shown still appear (as in Jupyter).
//
// Shared by the sandbox runner (sandbox.ts) and the exported HTML file
// (export.ts).
export const PLOT_BACKEND_MODULE = '__cs_backend';
export const PLOT_BACKEND_DIR = '/home/pyodide/__cs';

export const PLOT_BACKEND_SOURCE = `
import base64
import io
import sys

import js
from matplotlib._pylab_helpers import Gcf
from matplotlib.backend_bases import _Backend
from matplotlib.backends.backend_agg import FigureCanvasAgg, _BackendAgg

# Rendered at 2x for sharp lines on high-density screens; shown at 1x size.
SCALE = 2


def _emit(figure):
    buffer = io.BytesIO()
    figure.savefig(buffer, format="png", dpi=figure.dpi * SCALE, bbox_inches="tight")
    js.__csPlot(base64.b64encode(buffer.getvalue()).decode("ascii"), SCALE)


def show_all():
    # Printed text that came before the plot must appear before it.
    sys.stdout.flush()
    sys.stderr.flush()
    for manager in Gcf.get_all_fig_managers():
        _emit(manager.canvas.figure)
    Gcf.destroy_all()


class FigureCanvasCodeShare(FigureCanvasAgg):
    pass


@_Backend.export
class _BackendCodeShare(_BackendAgg):
    FigureCanvas = FigureCanvasCodeShare

    @staticmethod
    def show(*args, **kwargs):
        show_all()
`;

/** Python run after main.py: shows figures that were drawn but never shown. */
export const PLOT_SHOW_REMAINING = `
import sys as __cs_sys
if "${PLOT_BACKEND_MODULE}" in __cs_sys.modules:
    __cs_sys.modules["${PLOT_BACKEND_MODULE}"].show_all()
`;

/** Python run once after Pyodide loads: makes the backend importable and the default. */
export const PLOT_SETUP = `
import os as __cs_os, sys as __cs_sys
if "${PLOT_BACKEND_DIR}" not in __cs_sys.path:
    __cs_sys.path.append("${PLOT_BACKEND_DIR}")
__cs_os.environ["MPLBACKEND"] = "module://${PLOT_BACKEND_MODULE}"
`;

/** Python run before main.py: drops figures a previous run left open. */
export const PLOT_RESET = `
import sys as __cs_sys
if "matplotlib.pyplot" in __cs_sys.modules:
    __cs_sys.modules["matplotlib.pyplot"].close("all")
`;
