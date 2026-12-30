import { describe, expect, it } from 'vitest';
import { pickIgdbMatch } from '@/lib/igdb-match';

const game = (id: number, name: string) => ({ id, name, slug: `game-${id}` });

describe('pickIgdbMatch', () => {
  it('accepts a single exact match ignoring accents, punctuation and edition suffixes', () => {
    expect(pickIgdbMatch('Hades', [game(1, 'Hades II'), game(2, 'Hades')])).toEqual({
      match: game(2, 'Hades'),
      exactCount: 1,
    });
    expect(
      pickIgdbMatch('God of War', [game(3, 'God of War Ragnarök'), game(4, 'God of War')]),
    ).toEqual({ match: game(4, 'God of War'), exactCount: 1 });
    expect(
      pickIgdbMatch('Bloodborne', [game(5, 'Bloodborne: Game of the Year Edition')]),
    ).toEqual({
      match: game(5, 'Bloodborne: Game of the Year Edition'),
      exactCount: 1,
    });
    expect(
      pickIgdbMatch('Baldur’s Gate 3', [game(6, "Baldur's Gate 3")]),
    ).toEqual({ match: game(6, "Baldur's Gate 3"), exactCount: 1 });
  });

  it('leaves ambiguous titles untouched when several base entries share the name', () => {
    const result = pickIgdbMatch('Doom', [
      game(7, 'Doom'),
      game(8, 'DOOM'),
      game(9, 'Doom Eternal'),
    ]);
    expect(result).toEqual({ match: null, exactCount: 2 });
  });

  it('prefers literal base entries over edition suffixes', () => {
    expect(
      pickIgdbMatch('Ghost of Tsushima', [
        game(20, 'Ghost of Tsushima: Director’s Cut'),
        game(21, 'Ghost of Tsushima'),
      ]),
    ).toEqual({ match: game(21, 'Ghost of Tsushima'), exactCount: 1 });
  });

  it('disambiguates duplicate names by the plate PlayStation platform', () => {
    const oldHades = { ...game(30, 'Hades'), platforms: ['PC (Microsoft Windows)'] };
    const newHades = {
      ...game(31, 'Hades'),
      platforms: ['PlayStation 4', 'PlayStation 5', 'Nintendo Switch'],
    };
    expect(
      pickIgdbMatch('Hades', [oldHades, newHades], ['PS5']),
    ).toEqual({ match: newHades, exactCount: 1 });
    // If no candidate exists on the plate platform, leave it for a human.
    expect(pickIgdbMatch('Hades', [oldHades], ['PS5'])).toEqual({
      match: null,
      exactCount: 0,
    });
  });

  it('breaks same-name same-platform ties by the earliest release date', () => {
    const base = { ...game(40, 'Grand Theft Auto V'), released: '2013-09-17', platforms: ['PlayStation 3', 'PlayStation 4', 'PlayStation 5'] };
    const reRelease = { ...game(41, 'Grand Theft Auto V'), released: '2022-03-15', platforms: ['PlayStation 5'] };
    expect(
      pickIgdbMatch('Grand Theft Auto V', [reRelease, base], ['PS5']),
    ).toEqual({ match: base, exactCount: 1 });
    // Same release date on both: still ambiguous.
    expect(
      pickIgdbMatch(
        'Grand Theft Auto V',
        [base, { ...reRelease, released: base.released }],
        ['PS5'],
      ),
    ).toEqual({ match: null, exactCount: 2 });
  });

  it('falls back to a remastered edition on the plate platform when the literal entry is elsewhere', () => {
    const ps3Original = {
      ...game(50, 'Uncharted 2: Among Thieves'),
      platforms: ['PlayStation 3'],
    };
    const ps4Remaster = {
      ...game(51, 'Uncharted 2: Among Thieves Remastered'),
      platforms: ['PlayStation 4'],
    };
    expect(
      pickIgdbMatch('Uncharted 2: Among Thieves', [ps3Original, ps4Remaster], ['PS4']),
    ).toEqual({ match: ps4Remaster, exactCount: 1 });
    // The literal entry still wins when it exists on the plate platform.
    const ps4Original = {
      ...game(52, 'Uncharted 2: Among Thieves'),
      platforms: ['PlayStation 4'],
    };
    expect(
      pickIgdbMatch('Uncharted 2: Among Thieves', [ps4Remaster, ps4Original], ['PS4']),
    ).toEqual({ match: ps4Original, exactCount: 1 });
    // Without platform info there is no silent jump to another edition.
    expect(
      pickIgdbMatch('Uncharted 2: Among Thieves', [ps3Original, ps4Remaster]),
    ).toEqual({ match: ps3Original, exactCount: 1 });
  });

  it('returns no match when nothing normalises to the title', () => {
    expect(
      pickIgdbMatch('Grand Theft Auto V', [game(10, 'Grand Theft Auto V Enhanced')]),
    ).toEqual({ match: null, exactCount: 0 });
    expect(pickIgdbMatch('   ', [game(11, 'Hades')])).toEqual({
      match: null,
      exactCount: 0,
    });
  });
});
