import { PlainApiKeyAuth } from '@waha/core/auth/auth';
import { ApiKeyAuthMiddleware } from '@waha/core/auth/api-key-auth.middleware';
import { ApiKeyStrategy } from '@waha/core/auth/apiKey.strategy';
import { ApiKeyAuthService } from '@waha/core/auth/ApiKeyAuthService';

// Exercises the real middleware (passport.authenticate through the
// 'headerapikey' strategy), not a mock of passport. Regression: under the
// TypeScript 7 / TS6 emit, `import * as passport` yields an object without
// the prototype method `authenticate`, so every API request failed with 500.

const SECRET = 'correct-horse-battery-staple';

function fakeResponse() {
  const res: any = {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  return res;
}

function fakeRequest(headers: Record<string, string> = {}, query = {}) {
  return { headers, query: { ...query }, user: undefined } as any;
}

/**
 * Runs the middleware and resolves with the outcome once it either calls
 * next() or ends the response with an error body.
 */
function runMiddleware(
  middleware: ApiKeyAuthMiddleware,
  req: any,
): Promise<{ nextCalled: boolean; res: any }> {
  return new Promise((resolve, reject) => {
    const res = fakeResponse();
    const timer = setTimeout(
      () => reject(new Error('middleware did not finish')),
      2000,
    );
    const next = () => {
      clearTimeout(timer);
      resolve({ nextCalled: true, res });
    };
    try {
      middleware.use(req, res, next);
    } catch (err) {
      clearTimeout(timer);
      reject(err);
      return;
    }
    // Strategy verification is async (apiKeyService.get); poll until settled.
    const poll = setInterval(() => {
      if (res.body !== undefined) {
        clearInterval(poll);
        clearTimeout(timer);
        resolve({ nextCalled: false, res });
      }
    }, 5);
  });
}

describe('ApiKeyAuthMiddleware (passport headerapikey)', () => {
  let middleware: ApiKeyAuthMiddleware;

  beforeAll(() => {
    const apiKeyService = {
      get: async () => null,
    } as unknown as ApiKeyAuthService;
    // Registers the 'headerapikey' strategy on the shared passport instance,
    // exactly as the Nest app does at startup.
    new ApiKeyStrategy(new PlainApiKeyAuth(SECRET), apiKeyService);
    middleware = new ApiKeyAuthMiddleware(new PlainApiKeyAuth(SECRET));
  });

  it('passes the request through with the admin user for a valid x-api-key header', async () => {
    const req = fakeRequest({ 'x-api-key': SECRET });

    const outcome = await runMiddleware(middleware, req);

    expect(outcome.nextCalled).toBe(true);
    expect(req.user).toEqual(expect.objectContaining({ isAdmin: true }));
  });

  it('accepts a valid key from the query string and strips it from the query', async () => {
    const req = fakeRequest({}, { 'x-api-key': SECRET });

    const outcome = await runMiddleware(middleware, req);

    expect(outcome.nextCalled).toBe(true);
    expect(req.query['x-api-key']).toBeUndefined();
  });

  it('rejects a wrong key with 401 and does not call next', async () => {
    const req = fakeRequest({ 'x-api-key': 'wrong-key' });

    const outcome = await runMiddleware(middleware, req);

    expect(outcome.nextCalled).toBe(false);
    expect(outcome.res.statusCode).toBe(401);
    expect(req.user).toBeUndefined();
  });

  it('rejects a missing key with 401 and does not call next', async () => {
    const req = fakeRequest({});

    const outcome = await runMiddleware(middleware, req);

    expect(outcome.nextCalled).toBe(false);
    expect(outcome.res.statusCode).toBe(401);
  });

  it('skips authentication entirely when no API key is configured (NoAuth)', async () => {
    const { NoAuth } = await import('@waha/core/auth/auth');
    const open = new ApiKeyAuthMiddleware(new NoAuth());
    const req = fakeRequest({}, { 'x-api-key': 'anything' });

    const outcome = await runMiddleware(open, req);

    expect(outcome.nextCalled).toBe(true);
    expect(req.query['x-api-key']).toBeUndefined();
  });
});
