import type { Actor, Entry, Marks, Movie } from './types';

/** A film together with what TMDB's users think of it. */
export interface Film {
  movie: Movie;
  /** Their mean vote, 0 to 10, and how many voted. */
  vote: number;
  votes: number;
}

/** A film I know and the stars I gave it, or a guess at them; `weight` below 1 for a weaker hint. */
export interface Opinion {
  film: Film;
  stars: number;
  weight?: number;
}

/** Films that belong together for a reason: TMDB lists them next to one of mine, or they share an actor or a director. */
export interface Source {
  /** Tells sources apart. */
  key: string;
  /** How many stars more, or fewer, I gave that film, or the films of that person, than was to be expected. */
  over: number;
  /** 0 to 1: how much I like what this source stands for. */
  liking: number;
  films: Film[];
  /** What it stands for, to tell why a film was suggested: a film of mine or a person, and my stars for it. */
  movie?: Movie;
  actor?: Actor;
  /** With my films of theirs, the best first. */
  director?: { name: string; mine: Movie[] };
  stars?: number;
}

export interface Taste {
  /** My mean and theirs over the same films, in stars. */
  mine: number;
  theirs: number;
  /** How far I follow them: with 1, a film they rate one star higher gets one star more from me as well. */
  follow: number;
  /** How many stars more, or fewer, I give films of a genre than their votes would suggest. */
  lean: Map<string, number>;
}

export interface Suggestion extends Film {
  /** The stars I will probably give it. */
  guess: number;
  /** The sources I like that brought it up, the strongest reason first. */
  because: Source[];
}

/** Tuned on the public MovieLens ratings, where part of what each person said was hidden and had to be guessed. */
export const TUNE = {
  /** A few votes say little: this many average ones are added to every film. */
  votes: 120,
  usual: 6.6,
  /** Holds my mean, the slope and the genres back until there are enough films. */
  mean: 3,
  follow: 10,
  followAt: 0.8,
  genre: 8,
  near: 4,
  /** The same for directors: with 3, three of their films count for half of what they say together. */
  director: 3,
  /** A director I like is worth this many films next to one I like. */
  directorPull: 1.5,
  /** What being suggested by films I like counts for, beside the stars it will probably get. */
  pull: 0.5,
  /** How far down its list a film loses half its weight. */
  half: 8,
};

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

/** A film I have seen and my stars for it, 0 without any. */
export interface Given {
  movie: Movie;
  stars: number;
}

/** The stars I gave each film I have seen: those of its newest record that has some, otherwise those of its mark. 0 without any. */
export function starsGiven(entries: Entry[], marks: Marks): Map<number, Given> {
  const given = new Map<number, Given>();
  for (const m of Object.values(marks)) if (m.verdict === 'seen') given.set(m.movie.tmdbId!, { movie: m.movie, stars: m.rating });
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)) {
    const id = e.movie.tmdbId;
    if (id) given.set(id, { movie: e.movie, stars: e.rating || (given.get(id)?.stars ?? 0) });
  }
  return given;
}

/** TMDB's votes in stars. A film with few votes stays close to the average. */
export const crowd = (f: Film) => (f.vote * f.votes + TUNE.usual * TUNE.votes) / (f.votes + TUNE.votes) / 2;

/** Compares my stars with the votes of TMDB's users for the same films. */
export function learn(opinions: Opinion[]): Taste {
  const w = opinions.map((o) => o.weight ?? 1);
  const all = sum(w);
  const usual = TUNE.usual / 2;
  const mine = (sum(opinions.map((o, i) => o.stars * w[i]!)) + 3.5 * TUNE.mean) / (all + TUNE.mean);
  const theirs = (sum(opinions.map((o, i) => crowd(o.film) * w[i]!)) + usual * TUNE.mean) / (all + TUNE.mean);
  const dx = opinions.map((o) => crowd(o.film) - theirs);
  const follow =
    (sum(opinions.map((o, i) => dx[i]! * (o.stars - mine) * w[i]!)) + TUNE.followAt * TUNE.follow * 0.1) /
    (sum(dx.map((d, i) => d * d * w[i]!)) + TUNE.follow * 0.1);
  const rest = opinions.map((o, i) => o.stars - mine - follow * dx[i]!);
  const by = new Map<string, { sum: number; n: number }>();
  opinions.forEach((o, i) => {
    for (const g of o.film.movie.genres ?? []) {
      const s = by.get(g) ?? { sum: 0, n: 0 };
      by.set(g, { sum: s.sum + rest[i]! * w[i]!, n: s.n + w[i]! });
    }
  });
  return { mine, theirs, follow, lean: new Map([...by].map(([g, s]) => [g, s.sum / (s.n + TUNE.genre)])) };
}

/** The stars I would give a film, judged by its votes and genres alone. */
export function expect(t: Taste, f: Film): number {
  const genres = f.movie.genres ?? [];
  return t.mine + t.follow * (crowd(f) - t.theirs) + sum(genres.map((g) => t.lean.get(g) ?? 0)) / Math.max(1, genres.length ** 0.5);
}

/** How much stars from me count as liking a film: 0 well below my mean, 1 well above it. */
export const liking = (t: Taste, stars: number) => Math.max(0, Math.min(1, 0.5 + (stars - t.mine) / 2));

/** What my stars for a director's films say about the rest of them. Nothing without such a film. */
export function byDirector(t: Taste, id: number, name: string, films: Film[], rated: ReadonlyMap<number, Opinion & { movie: Movie }>): Source | null {
  const mine = films.flatMap((f) => rated.get(f.movie.tmdbId!) ?? []).sort((a, b) => b.stars - a.stars);
  if (!mine.length) return null;
  const stars = sum(mine.map((m) => m.stars)) / mine.length;
  return {
    key: `d${id}`,
    over: sum(mine.map((m) => m.stars - expect(t, m.film))) / (mine.length + TUNE.director),
    liking: liking(t, stars),
    films,
    director: { name, mine: mine.map((m) => m.movie) },
    stars,
  };
}

/** Every film of the sources that I do not know yet, the likeliest favourites first. */
export function suggest(t: Taste, sources: Source[], known: ReadonlySet<number>): Suggestion[] {
  const found = new Map<number, { film: Film; from: { source: Source; near: number }[] }>();
  for (const source of sources) {
    source.films.forEach((film, i) => {
      const id = film.movie.tmdbId!;
      if (known.has(id)) return;
      const f = found.get(id) ?? { film, from: [] };
      f.from.push({ source, near: 1 / (1 + i / TUNE.half) });
      found.set(id, f);
    });
  }
  const scored = [...found.values()].map(({ film, from }) => {
    const base = expect(t, film);
    // A film next to those I gave more stars than usual will probably do better than its votes alone say.
    const beside = from.filter((x) => !x.source.director);
    const near = sum(beside.map((x) => x.near));
    // What a director is worth to me holds for all their films alike. Two directors of one film share it.
    const directors = Math.max(1, from.length - beside.length);
    const directed = sum(from.map((x) => (x.source.director ? x.source.over / directors : 0)));
    const guess = base + directed + sum(beside.map((x) => x.near * x.source.over)) / (near + TUNE.near);
    const weight = (x: (typeof from)[number]) => (x.source.director ? TUNE.directorPull / directors : x.near);
    const pull = sum(from.map((x) => weight(x) * x.source.liking));
    /** What got more stars than I usually give explains a film best. */
    const speaks = (x: (typeof from)[number]) => weight(x) * (x.source.liking - 0.5);
    return {
      ...film,
      guess: Math.max(0.5, Math.min(5, guess)),
      because: from.filter((x) => x.source.liking >= 0.5).sort((a, b) => speaks(b) - speaks(a)).map((x) => x.source),
      score: guess + TUNE.pull * Math.log1p(pull),
    };
  });
  return scored.sort((a, b) => b.score - a.score).map(({ score: _, ...s }) => s);
}
