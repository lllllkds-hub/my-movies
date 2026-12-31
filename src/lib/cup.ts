/** A choice between two films, by TMDB number: the one I like better, then the other. */
export type Choice = readonly [better: number, other: number];

/** Two films to choose from. */
export interface Match {
  pair: [left: number, right: number];
  /** What they play for, such as "8강" or "2위 결정전". This is game `game` of `games` for it. */
  name: string;
  game: number;
  games: number;
  /** Films that have their place, the best first. */
  placed: number[];
  /** The place that one of the two gets or has. */
  place: number;
}

/** Asks for one choice after the other and gives the order in the end. */
type Game = Generator<Match, number[], number>;

/** The round of a knock-out with `films` films that this game belongs to. */
function round(films: number, game: number) {
  // The first round leaves 8, 16 or 32 of them, so some do not have to play in it.
  let left = 2 ** (Math.ceil(Math.log2(films)) - 1);
  let games = films - left;
  let at = game;
  while (at > games) {
    at -= games;
    left /= 2;
    games = left;
  }
  return { name: left === 1 ? '결승' : `${left * 2}강`, game: at, games };
}

/** A world cup gives the first place. Each place after that goes to one of the films that only lost to those before. */
function* cup(films: number[], places: number): Game {
  const beaten = new Map(films.map((f) => [f, [] as number[]]));
  const behind = (f: number): number => beaten.get(f)!.reduce((n, o) => n + 1 + behind(o), 0);
  const placed: number[] = [];
  let open = films;
  while (open.length && placed.length < places) {
    const place = placed.length + 1;
    const games = open.length - 1;
    for (let game = 1; open.length > 1; game++) {
      // Those that have beaten fewest play first: that takes the fewest games.
      const [a, b] = (place > 1 ? [...open].sort((x, y) => behind(x) - behind(y)) : open) as [number, number];
      const better = yield { pair: [a, b], placed, place, ...(place > 1 ? { name: `${place}위 결정전`, game, games } : round(films.length, game)) };
      beaten.get(better)!.push(better === a ? b : a);
      open = [...open.filter((f) => f !== a && f !== b), better];
    }
    placed.push(open[0]!);
    open = beaten.get(open[0]!)!;
  }
  return placed;
}

/** Films that came later find their place in an order that stands, each in three or four games. */
function* join(order: number[], later: number[], places: number): Game {
  const line = [...order];
  for (const [i, film] of later.entries()) {
    let from = 0;
    let to = Math.min(line.length, places);
    while (from < to) {
      const at = (from + to) >> 1;
      const better = yield { pair: [film, line[at]!], placed: line.slice(0, places), place: at + 1, name: '새 영화', game: i + 1, games: later.length };
      if (better === film) to = at;
      else from = at + 1;
    }
    line.splice(from, 0, film);
  }
  return line;
}

/**
 * Follows my choices to the next two films, or to the order that they give. With an `order` that stands, `films` join it.
 * What follows from earlier choices is not asked again, also when films were taken out or came in meanwhile.
 */
export function play(order: number[], films: number[], choices: readonly Choice[], places: number): { match: Match; order?: never } | { match?: never; order: number[] } {
  const beaten = new Map<number, number[]>();
  for (const [better, other] of choices) beaten.set(better, [...(beaten.get(better) ?? []), other]);
  const beats = (a: number, b: number): boolean => (beaten.get(a) ?? []).some((f) => f === b || beats(f, b));
  const chosen = (a: number, b: number) => beaten.get(a)?.includes(b) || beaten.get(b)?.includes(a);

  const game = order.length ? join(order, films, places) : cup(films, places);
  let shown: number[] = [];
  let step = game.next();
  while (!step.done) {
    let [a, b] = step.value.pair;
    // A film that plays again stays on its side.
    if (shown[1] === a || shown[0] === b) [a, b] = [b, a];
    const better = beats(a, b) ? a : beats(b, a) ? b : null;
    if (better === null) return { match: { ...step.value, pair: [a, b] } };
    if (chosen(a, b)) shown = [a, b];
    step = game.next(better);
  }
  return { order: step.value };
}

/** A list in any order, so that the films do not always meet in the same way. */
export function shuffle<T>(list: readonly T[], random = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** About how many choices so many films take: the mean of a few games. */
export function choicesFor(films: number, places: number): number {
  const GAMES = 40;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let n = 0;
  for (let i = 0; i < GAMES; i++) {
    const game = cup(shuffle(Array.from({ length: films }, (_, f) => f), random), places);
    for (let step = game.next(); !step.done; step = game.next(Math.min(...step.value.pair))) n++;
  }
  return n / GAMES < 10 ? Math.round(n / GAMES) : Math.round(n / GAMES / 5) * 5;
}
