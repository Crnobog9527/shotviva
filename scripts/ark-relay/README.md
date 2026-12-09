# Ark relay

Vercel's functions reach Volcano Engine Ark (cn-beijing only) across the border, and the connect
phase sometimes times out (`UND_ERR_CONNECT_TIMEOUT`). This relay runs inside Volcano Engine's
network and passes two Ark calls through unchanged:

- `POST /<RELAY_SECRET>/api/v3/images/generations`
- `GET  /<RELAY_SECRET>/api/v3/models`

Everything else returns 404. The caller's `Authorization` header (the Ark key) is forwarded as is;
the relay stores no key. A connect-phase failure to Ark is retried once (the body never reached
Ark, so it cannot bill twice); a later failure returns 502, and no answer within 300 s returns 504.

## Call log

Each allowed call prints one JSON line on stdout once both sides are done: the caller's connection
closed and Ark's call settled.

```json
{"msg":"ark call","path":"images/generations","client_id":"sv-3f2504e04f89-1","outcome":"ok",
 "connect_retries":0,"request_bytes":812345,"upstream_headers_ms":64012,"status":200,
 "ark_request_id":"…","response_bytes":612,"upstream_body_ms":64100,"total_ms":64120}
```

`outcome` is `ok`, `client_closed` (Shotviva gave up before the answer was sent), `upstream_failed`,
`upstream_timeout`, `upstream_body_failed` (Ark answered but its body broke off: the image may
exist and be billed) or `bad_request`. `client_id` is Shotviva's `X-Client-Request-Id`
(`sv-<job12>-<n>`, anything else is dropped). It is forwarded to Ark too, so the same id is in Ark's
own call logs. Lines never contain the secret, the Ark key, the prompt, image data or links.
404s (wrong secret or path) are not logged.

When Shotviva gives up first (its 240 s deadline while Ark is still generating), the relay does not
cancel Ark's call: Ark finishes and bills it anyway. The line then waits for Ark's answer and
carries `caller_closed_ms` (when Shotviva left), `status` and `ark_request_id`, with outcome
`client_closed`. `upstream_headers_ms`, `upstream_body_ms`, `caller_closed_ms` and `total_ms` are
all measured from when the relay received the request.

## Deploy (veFaaS web app, Node 20)

1. Upload `relay.mjs` and `server.mjs`; start command `node server.mjs`; port 8000.
2. Env: `RELAY_SECRET` = a random string of 24+ characters (`openssl rand -hex 24`).
3. Function timeout 300 s; API gateway trigger timeout 300 s (or off). Both must stay above
   Shotviva's 240 s provider deadline.
4. Function config → 日志 → enable delivery to TLS (默认日志集: project `tls-vefaas`, topic
   `tls-vefaas-logstore`), retention 7 days. Search the full text `ark call` there (a query by
   field such as `msg:"ark call"` needs a key-value index on `msg` first).
   Then search the same topic for the first 8 characters of `RELAY_SECRET` (it is the first path
   segment, and platform access or gateway logs may record request paths). If it shows up, turn
   those access logs off and set a new secret (and the new base URL in the provider row).
5. Check: `GET https://<host>/<secret>/api/v3/models` without a key returns Ark's 401
   `AuthenticationError`; any other path returns 404 `RelayNotFound`.

## Switch Shotviva to it

Admin, providers, the Seedream row: set the base URL to `https://<host>/<secret>/api/v3`, run the
connection test, save. To undo, set it back to `https://ark.cn-beijing.volces.com/api/v3`.
No deploy is needed either way. The secret is the first path segment, so it is in that row and
also in the veFaaS and API gateway access logs; keep those logs to the account owner, and rotate
the secret (new env value, then the row) if it leaks. The Ark key travels in a header and is not logged.
