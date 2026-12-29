import { Queue } from "bullmq";
import { randomUUID } from "crypto";
import { config } from "../config";
import { redis, redisOptions } from "../lib/redis";
import { SessionError, StartMessage } from "./messages";
import { sessionStore } from "./store";

export type SessionLimits = {
  idleTimeoutSeconds: number;
  maxSessionSeconds: number;
};

export type SessionJob = Omit<StartMessage, "type"> & {
  person: string;
  limits: SessionLimits;
};

export const QUEUE_NAME = "sessions";

export const sessionQueue = new Queue<SessionJob>(QUEUE_NAME, {
  connection: redisOptions,
});

// Counts for all workers together
export const applySessionLimit = () =>
  sessionQueue.setGlobalConcurrency(config.maxSessions);

export const getWaitingIds = () => sessionQueue.getRanges(["waiting"], 0, -1, true);
export const getActiveIds = () => sessionQueue.getRanges(["active"], 0, -1, true);

export async function getCapacity() {
  const { active = 0, waiting = 0 } = await sessionQueue.getJobCounts(
    "active",
    "waiting",
  );
  return {
    running: active,
    maxRunning: config.maxSessions,
    waiting,
    maxWaiting: config.maxWaiting,
    idleTimeoutSeconds: config.idleTimeoutSeconds,
  };
}

async function checkStartRate(person: string) {
  // The minute starts with the first program
  const key = `starts:${person}`;
  const replies = await redis
    .multi()
    .set(key, 0, "EX", 60, "NX")
    .incr(key)
    .exec();

  if (Number(replies?.[1]?.[1]) > config.maxStartsPerMinute) {
    throw new SessionError(
      "TOO_MANY_REQUESTS",
      "You started too many programs. Try again in a minute.",
    );
  }
}

async function addSession(
  person: string,
  { type: _type, ...program }: StartMessage,
): Promise<string> {
  // Counted from the real queue, so there is no counter that can get stuck
  const jobs = await sessionQueue.getJobs(["active", "waiting"]);

  const own = jobs.filter((job) => job?.data.person === person).length;
  if (own >= config.maxSessionsPerPerson) {
    throw new SessionError(
      "TOO_MANY_SESSIONS",
      `You can have ${config.maxSessionsPerPerson} programs open at a time. Stop one first.`,
    );
  }
  if (jobs.length >= config.maxSessions + config.maxWaiting) {
    throw new SessionError(
      "SERVER_BUSY",
      "All places are taken and the waiting line is full. Try again shortly.",
    );
  }

  // The ID is also the key to the session, so it must be impossible to guess
  const id = randomUUID();
  await sessionStore.keepAlive(id);
  await sessionQueue.add(
    "session",
    {
      ...program,
      person,
      limits: {
        idleTimeoutSeconds: config.idleTimeoutSeconds,
        maxSessionSeconds: config.maxSessionSeconds,
      },
    },
    { jobId: id, removeOnComplete: true, removeOnFail: true },
  );
  return id;
}

// Sessions are added one by one, so every check sees the real numbers
let lastStart: Promise<unknown> = Promise.resolve();

export async function createSession(
  person: string,
  message: StartMessage,
): Promise<string> {
  await checkStartRate(person);

  const session = lastStart.then(() => addSession(person, message));
  lastStart = session.catch(() => {});
  return session;
}

// Returns false when the session is not in the waiting line
export async function leaveLine(id: string): Promise<boolean> {
  if (!(await getWaitingIds()).includes(id)) return false;
  return sessionQueue.remove(id).then(
    (removed) => removed === 1,
    () => false, // it started in the meantime
  );
}

// Frees the places of people who closed the page while waiting
export async function removeAbandoned(): Promise<void> {
  for (const id of await getWaitingIds()) {
    if (!(await sessionStore.isAlive(id))) await leaveLine(id);
  }
}
