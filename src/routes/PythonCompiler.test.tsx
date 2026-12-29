import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../features/theme/ThemeProvider';
import { RoomTransitionProvider } from '../features/transition/RoomTransitionProvider';
import RoomTransitionOverlay from '../features/transition/RoomTransitionOverlay';
import PythonCompiler from './PythonCompiler';

// Same tree as JavaScriptCompiler.test.tsx (both context providers are
// required by the page's hooks).
function renderPage() {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <RoomTransitionProvider>
          <PythonCompiler />
          <RoomTransitionOverlay />
        </RoomTransitionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

test('sets its own title, description and canonical URL', () => {
  renderPage();
  expect(document.title).toMatch(/python online compiler/i);
  expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toMatch(/python/i);
  expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://codeshare.in/python-online-compiler');
});

test('renders the H1 and the Run CTA as a real link to a new Python room', () => {
  renderPage();
  expect(screen.getByRole('heading', { level: 1, name: /python online compiler/i })).toBeInTheDocument();
  const link = screen.getByRole('link', { name: /run python now/i });
  expect(link.getAttribute('href')).toMatch(/^\/code\/[a-z0-9]{12}\?type=python$/);
});

test('clicking the CTA starts the room transition instead of navigating immediately', () => {
  renderPage();
  fireEvent.click(screen.getByRole('link', { name: /run python now/i }));
  expect(screen.getByText(/\/r\//)).toBeInTheDocument();
});

test('publishes the FAQ as structured data matching what is on the page', () => {
  renderPage();
  const script = document.querySelector('script[type="application/ld+json"]');
  const data = JSON.parse(script?.textContent ?? '{}');
  const faq = data['@graph'].find((node: { '@type': string }) => node['@type'] === 'FAQPage');
  expect(faq.mainEntity.length).toBeGreaterThan(3);
  for (const { name } of faq.mainEntity) expect(screen.getByText(name)).toBeInTheDocument();
});

test('links back home and across to the JavaScript and React pages', () => {
  renderPage();
  expect(screen.getByRole('link', { name: /^← home$/i })).toHaveAttribute('href', '/');
  expect(screen.getByRole('link', { name: /online javascript compiler/i })).toHaveAttribute('href', '/javascript-compiler');
  expect(screen.getByRole('link', { name: /react playground/i })).toHaveAttribute('href', '/react-playground');
});
