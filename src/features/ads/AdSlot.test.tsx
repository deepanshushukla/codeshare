import { afterEach, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import AdSlot from './AdSlot';
import { adsenseConfig, adsTxtLine } from '../../lib/adsense';

const SCRIPT = 'script#adsbygoogle-js';

afterEach(() => {
  vi.unstubAllEnvs();
  document.querySelector(SCRIPT)?.remove();
  delete window.adsbygoogle;
});

test('accepts only a well-formed publisher id and slot', () => {
  expect(adsenseConfig({})).toBeNull();
  expect(adsenseConfig({ VITE_ADSENSE_CLIENT: 'pub-1234567890123456' })).toBeNull();
  expect(adsenseConfig({ VITE_ADSENSE_CLIENT: 'ca-pub-1234567890123456' })).toEqual({
    client: 'ca-pub-1234567890123456',
    slot: null,
  });
  expect(
    adsenseConfig({ VITE_ADSENSE_CLIENT: ' ca-pub-1234567890123456 ', VITE_ADSENSE_SLOT: '9876543210' }),
  ).toEqual({ client: 'ca-pub-1234567890123456', slot: '9876543210' });
  expect(adsenseConfig({ VITE_ADSENSE_CLIENT: 'ca-pub-1234567890123456', VITE_ADSENSE_SLOT: 'abc' })?.slot).toBeNull();
});

test('ads.txt line uses the pub- id', () => {
  expect(adsTxtLine('ca-pub-1234567890123456')).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0');
});

test('does nothing when AdSense is not configured', () => {
  const { container } = render(<AdSlot />);
  expect(container).toBeEmptyDOMElement();
  expect(document.querySelector(SCRIPT)).toBeNull();
});

test('client only: loads the script for review but renders no unit', () => {
  vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-1234567890123456');
  const { container } = render(<AdSlot />);
  expect(container).toBeEmptyDOMElement();
  const script = document.querySelector<HTMLScriptElement>(SCRIPT);
  expect(script?.src).toBe(
    'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1234567890123456',
  );
});

test('client and slot: renders a labelled unit and requests one ad', () => {
  vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-1234567890123456');
  vi.stubEnv('VITE_ADSENSE_SLOT', '9876543210');
  render(
    <>
      <AdSlot />
      <AdSlot />
    </>,
  );
  expect(screen.getAllByRole('complementary', { name: 'Advertisement' })).toHaveLength(2);
  expect(document.querySelectorAll(SCRIPT)).toHaveLength(1);
  expect(window.adsbygoogle).toHaveLength(2);
  const ins = document.querySelector('ins.adsbygoogle');
  expect(ins).toHaveAttribute('data-ad-client', 'ca-pub-1234567890123456');
  expect(ins).toHaveAttribute('data-ad-slot', '9876543210');
});
