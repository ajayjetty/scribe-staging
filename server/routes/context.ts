/** What every routes file is given: the app, the database, and the few helpers all routes share. */
import type express from "express";
import type { Request, RequestHandler, Response } from "express";
import type multer from "multer";
import type { Db, Q } from "../db";
import { type User } from "../notes";
import { NotFound } from "../kinds";

export type Handler = (req: Request, res: Response) => Promise<void>;

export type Routes = {
  app: express.Express;
  db: Db;
  /** A page or download for a signed-in person. */
  get: (path: string, fn: Handler) => void;
  /** A form post from a signed-in person, checked for the form token after any upload is read. */
  post: (path: string, fn: Handler, ...before: RequestHandler[]) => void;
  handle: (fn: Handler) => RequestHandler;
  /** Work for the signed-in person's organisation, inside the wall. */
  walled: <T>(req: Request, fn: (q: Q, user: User) => Promise<T>) => Promise<T>;
  show: (req: Request, res: Response, title: string, body: string) => Promise<void>;
  flashTo: (res: Response, path: string, message?: string, bad?: boolean) => void;
  only: (user: User, ...roles: string[]) => void;
  backToNote: (req: Request, res: Response, noteId: number, message?: string) => Promise<void>;
  upload: multer.Multer;
  uploadVisit: multer.Multer;
};

/** A positive whole number from an address, or "not found". */
export const id = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new NotFound("Not found.");
  return n;
};
