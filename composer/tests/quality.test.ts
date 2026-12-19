import { describe, expect, it } from 'vitest';
import { normalizeQuality, rankStreams } from '../src/lib/quality';

describe('normalizeQuality', () => {
  it('normalizes numeric and string qualities', () => {
    expect(normalizeQuality(2160)).toBe('4k');
    expect(normalizeQuality('1080p')).toBe('1080p');
    expect(normalizeQuality('720')).toBe('720p');
    expect(normalizeQuality('360p')).toBe('360p');
    expect(normalizeQuality(undefined)).toBe('unknown');
  });
  it('falls back to hint text when quality is missing', () => {
    expect(normalizeQuality(undefined, 'Film 1080p Türkçe Dublaj')).toBe('1080p');
    expect(normalizeQuality('', '4K HDR stream')).toBe('4k');
  });
});

describe('rankStreams', () => {
  const rows = [
    { name: 'a', quality: 720, title: 'x' },
    { name: 'b', quality: '1080p', title: 'y' },
    { name: 'c', quality: '4K', title: 'z' },
    { name: 'd', quality: '1080p', title: 'Türkçe Dublaj' },
  ];

  it('sorts by quality order and keeps original order within same quality', () => {
    expect(rankStreams(rows).map((r) => r.name)).toEqual(['c', 'b', 'd', 'a']);
  });

  it('filters streams below minQuality including unknown', () => {
    const out = rankStreams([...rows, { name: 'e', title: 'no quality' }], { minQuality: '1080p' });
    expect(out.map((r) => r.name)).toEqual(['c', 'b', 'd']);
  });

  it('4k only profile returns only 4k streams', () => {
    const out = rankStreams([...rows, { name: 'u' }], { minQuality: '4k' });
    expect(out.map((r) => r.name)).toEqual(['c']);
  });

  it('maxPerScraper limits results', () => {
    expect(rankStreams(rows, { maxPerScraper: 2 }).map((r) => r.name)).toEqual(['c', 'b']);
  });

  it('preferAudio dub moves dubbed streams first within same quality', () => {
    expect(rankStreams(rows, { preferAudio: 'dub' }).map((r) => r.name)).toEqual(['c', 'd', 'b', 'a']);
  });

  it('preferAudio sub prefers subtitled streams over dubbed', () => {
    const out = rankStreams(
      [
        { name: 'dub', quality: '1080p', title: 'Türkçe Dublaj' },
        { name: 'sub', quality: '1080p', title: 'Türkçe Altyazılı' },
        { name: 'neutral', quality: '1080p', title: 'Orijinal' },
      ],
      { preferAudio: 'sub' }
    );
    expect(out.map((r) => r.name)).toEqual(['sub', 'neutral', 'dub']);
  });

  it('is tolerant of invalid input', () => {
    expect(rankStreams(null)).toEqual([]);
    expect(rankStreams([null, 1, 'x', { name: 'ok' }]).map((r) => r.name)).toEqual(['ok']);
  });
});
