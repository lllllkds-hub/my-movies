export interface Actor {
  /** TMDB's number for the person. */
  id: number;
  name: string;
  /** TMDB path of a portrait. */
  photo?: string;
}

export interface Movie {
  tmdbId: number | null;
  title: string;
  original?: string;
  year?: number;
  /** Minutes. Missing when nobody knows it, never 0. */
  runtime?: number;
  genres?: string[];
  director?: string;
  /** The main cast, the leads first. Missing until TMDB was asked, empty when it knows nobody. */
  cast?: Actor[];
  /** TMDB path such as "/abc.jpg", or a full/relative URL. */
  poster?: string;
}

export interface Entry {
  id: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  movie: Movie;
  /** 0.5 to 5 in half steps; 0 means "not rated". */
  rating: number;
  review: string;
  place: string;
  seat: string;
  /** A ticket photo is stored under photoId(id, 'ticket'). */
  ticket: boolean;
  /** An own poster image is stored under photoId(id, 'cover'). */
  cover: boolean;
  /** Chosen as the film of its year. */
  pick?: true;
  createdAt: number;
  updatedAt: number;
}

export type PhotoKind = 'ticket' | 'cover';
export const photoId = (entryId: string, kind: PhotoKind) => `${entryId}-${kind}`;

export interface Settings {
  tmdbKey?: string;
  /** Films that I keep out of the ten best of their year, by TMDB number. */
  leftOut?: number[];
  /** My order of the best films of a year, by TMDB number. */
  ranking?: Record<string, number[]>;
}

/** Seen, but on a day nobody knows; not seen yet and kept for later; or not wanted. */
export type Verdict = 'seen' | 'later' | 'no';

/** What was said about a film that is not in the calendar. */
export interface Mark {
  /** Its `tmdbId` is always known. */
  movie: Movie;
  verdict: Verdict;
  /** Stars for a film that was seen; 0 means "not rated". */
  rating: number;
  /** The mean vote of TMDB's users, 0 to 10, and how many voted. */
  vote: number;
  votes: number;
  updatedAt: number;
}

/** By TMDB number. */
export type Marks = Record<string, Mark>;

/** undefined = leave as is, null = delete, Blob = replace. */
export type PhotoEdits = Partial<Record<PhotoKind, Blob | null>>;
