import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LegalPage from './LegalPage';

function renderPage(kind: 'privacy' | 'terms') {
  return render(
    <MemoryRouter>
      <LegalPage kind={kind} />
    </MemoryRouter>,
  );
}

test('privacy page has its own title, heading and a contact address', () => {
  renderPage('privacy');
  expect(document.title).toMatch(/privacy policy/i);
  expect(screen.getByRole('heading', { level: 1, name: /privacy policy/i })).toBeInTheDocument();
  expect(screen.getByText(/google or\s+github/i)).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: /@/ }).length).toBeGreaterThan(0);
});

test('terms page has its own title and links to the privacy policy', () => {
  renderPage('terms');
  expect(document.title).toMatch(/terms of service/i);
  expect(screen.getByRole('heading', { level: 1, name: /terms of service/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
});
