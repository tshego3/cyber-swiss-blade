import { connect } from 'cloudflare:sockets';
import type { StatusResponse } from '../../shared/protocol';
import { handleAdmin } from './admin';
import { authenticate, handleLogin, handlePassword, handleProfile, handleSetup, isSetupRequired, renewal, sessionResponse, type AuthEnv } from './auth';
import { deviceInfo, listSessions, revokeSession, revokeSessions } from './sessions';
import { httpError, isHttpError, json, readJson, readObject } from './http';
import { parseMongoUri, withDatabase, type Connector, type MongoDatabase } from './mongo/client';
import { handleSync, parseSyncRequest, type ValidationError } from './sync';
import { RELAY_MAX_BODY_BYTES, RELAY_MODELS_PATH, RELAY_PATH, UPSTREAM_STATUS_HEADER, parseRelayModelsRequest, parseRelayRequest } from '../../shared/relay';
import { relayChat, relayModels } from './relay';

export interface Env {
  readonly MONGODB_URI: string;
  readonly API_TOKEN: string;
  readonly SESSION_SECRET?: string;
  readonly MONGODB_DB: string;
  readonly ALLOWED_ORIGINS: string;
}

const MIN_SECRET_LENGTH = 32;

const connector: Connector = (address, tls) =>
  connect({ hostname: address.host, port: address.port }, { secureTransport: tls ? 'on' : 'off', allowHalfOpen: false });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    const cors = corsHeaders(origin, env.ALLOWED_ORIGINS);
    if (origin && !cors) return json({ error: 'Origin not allowed.' }, 403, {});
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors ?? {} });
    try {
      if (request.method === 'POST' && (pathOf(request) === RELAY_PATH || pathOf(request) === RELAY_MODELS_PATH)) return withHeaders(await relay(request, env), cors ?? {});
      return json(await route(request, env), 200, cors ?? {});
    } catch (error) {
      if (isHttpError(error)) return json({ error: error.message }, error.status, cors ?? {});
      if (isValidationError(error)) return json({ error: error.message }, 400, cors ?? {});
      console.error('Request failed', error);
      return json({ error: 'The sync server could not complete the request.' }, 502, cors ?? {});
    }
  },
};

function pathOf(request: Request): string {
  return new URL(request.url).pathname.split('/').filter(Boolean).join('/');
}

function authEnv(env: Env): AuthEnv {
  if (!env.API_TOKEN || env.API_TOKEN.length < MIN_SECRET_LENGTH) throw httpError(500, 'The server is not configured.');
  return { secret: env.API_TOKEN, sessionSecret: env.SESSION_SECRET && env.SESSION_SECRET.length >= MIN_SECRET_LENGTH ? env.SESSION_SECRET : env.API_TOKEN, now: Date.now };
}

function withHeaders(response: Response, headers: Readonly<Record<string, string>>): Response {
  const merged = new Headers(response.headers);
  for (const [name, value] of Object.entries(headers)) merged.set(name, value);
  return new Response(response.body, { status: response.status, headers: merged });
}

async function route(request: Request, env: Env): Promise<object> {
  const auth = authEnv(env);
  const databaseName = env.MONGODB_DB || 'cyber_swiss_blade';
  const segments = new URL(request.url).pathname.split('/').filter(Boolean);
  return withDatabase(parseMongoUri(env.MONGODB_URI), databaseName, connector, (database) => dispatch(database, request, segments, auth));
}

// Chat relay for providers without browser (CORS) support. The database is used only to check the session,
// and its connection closes before the reply streams.
async function relay(request: Request, env: Env): Promise<Response> {
  const auth = authEnv(env);
  const context = await withDatabase(parseMongoUri(env.MONGODB_URI), env.MONGODB_DB || 'cyber_swiss_blade', connector, (database) => authenticate(database, request, auth));
  if (!context.isAdmin && context.grants.chat?.edit !== true) throw httpError(403, 'You do not have permission to do this.');
  const body = await readJson(request, RELAY_MAX_BODY_BYTES);
  if (pathOf(request) === RELAY_MODELS_PATH) {
    const models = parseRelayModelsRequest(body);
    if (!models) throw httpError(400, 'The relay request is not valid.');
    return relayModels(models);
  }
  const parsed = parseRelayRequest(body);
  if (!parsed) throw httpError(400, 'The relay request is not valid.');
  return relayChat(parsed);
}

async function dispatch(database: MongoDatabase, request: Request, segments: readonly string[], auth: AuthEnv): Promise<object> {
  const { method } = request;
  const path = segments.join('/');
  if (method === 'GET' && path === 'status') {
    const body: StatusResponse = { ok: true, database: database.name, serverTime: new Date(auth.now()).toISOString(), setupRequired: await isSetupRequired(database) };
    return body;
  }
  if (method === 'POST' && path === 'auth/setup') return handleSetup(database, await readObject(request), auth, deviceInfo(request));
  if (method === 'POST' && path === 'auth/login') return handleLogin(database, await readObject(request), auth, deviceInfo(request));

  const context = await authenticate(database, request, auth);
  if (method === 'GET' && path === 'auth/me') return sessionResponse(database, context.user, auth, renewal(context));
  if (method === 'GET' && path === 'auth/sessions') return listSessions(database, context.user.id, context.sessionId, auth.now());
  // DELETE auth/sessions ends the other sessions. DELETE auth/sessions/current signs this device out.
  if (method === 'DELETE' && path === 'auth/sessions') {
    await revokeSessions(database, context.user.id, context.sessionId);
    return { ok: true };
  }
  if (method === 'DELETE' && segments.length === 3 && segments[0] === 'auth' && segments[1] === 'sessions') {
    const id = segments[2] === 'current' ? context.sessionId : (segments[2] ?? '');
    await revokeSession(database, context.user.id, id);
    return { ok: true };
  }
  if (method === 'POST' && path === 'auth/password') return handlePassword(database, context, await readObject(request), auth);
  if (method === 'PUT' && path === 'auth/profile') return handleProfile(database, context, await readObject(request), auth);
  if (method === 'POST' && path === 'sync') {
    const syncRequest = parseSyncRequest(await readJson(request));
    return handleSync(database, syncRequest, auth.now, { userId: context.user.id, isAdmin: context.isAdmin, grants: context.grants });
  }
  if (segments[0] === 'admin') return handleAdmin(database, context, method, segments.slice(1), () => readObject(request), auth.now());
  throw httpError(404, 'Not found.');
}

function corsHeaders(origin: string | null, allowed: string): Record<string, string> | null {
  const origins = allowed.split(',').map((value) => value.trim());
  if (!origin || !origins.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Expose-Headers': UPSTREAM_STATUS_HEADER,
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function isValidationError(error: unknown): error is ValidationError {
  return typeof error === 'object' && error !== null && 'type' in error && error.type === 'validation';
}
