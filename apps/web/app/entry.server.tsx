import { PassThrough } from 'node:stream';
import type { EntryContext, HandleDataRequestFunction, HandleErrorFunction, RouterContextProvider } from 'react-router';
import { ServerRouter } from 'react-router';
import { createReadableStreamFromReadable } from '@react-router/node';
import { isbot } from 'isbot';
import type { RenderToPipeableStreamOptions } from 'react-dom/server';
import { renderToPipeableStream } from 'react-dom/server';
import { errorSummary, isNotAvailable } from '@sem3/core';
import { failureContext, nonceContext } from './context.ts';

// React Router's server entry, as its default for Node, with two additions:
// - the content security policy's nonce on every script the page renders (S14): React Router gives the router's nonce
//   to the scripts it renders (Scripts, ScrollRestoration), and React to its own;
// - the one point where a failure becomes the answer (S17). An error that means "not available" (the database
//   cannot be reached, the settings cannot be used, the core's own "not available") makes the response status 503,
//   for a page and for page data alike. The root error boundary shows the not-available page. Any other error stays a
//   500. Only the error's name and code are logged, never its message or the request's path (S18).

export const streamTimeout = 5_000;

export const handleError: HandleErrorFunction = (error, { request, context }) => {
  if (request.signal.aborted) return;
  const notAvailable = isNotAvailable(error);
  if (notAvailable) context.get(failureContext).notAvailable = true;
  console.error(`${notAvailable ? 'not available' : 'error'}: ${errorSummary(error)}`);
};

const statusFor = (status: number, context: RouterContextProvider) =>
  (context.get(failureContext).notAvailable ? 503 : status);

export const handleDataRequest: HandleDataRequestFunction = (response, { context }) => {
  const status = statusFor(response.status, context as RouterContextProvider);
  return status === response.status ? response
    : new Response(response.body, { status, statusText: '', headers: response.headers });
};

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  loadContext: RouterContextProvider,
) {
  responseStatusCode = statusFor(responseStatusCode, loadContext);
  if (request.method.toUpperCase() === 'HEAD') return new Response(null, { status: responseStatusCode, headers: responseHeaders });
  const nonce = loadContext.get(nonceContext);

  return new Promise<Response>((resolve, reject) => {
    let shellRendered = false;
    const userAgent = request.headers.get('user-agent');
    const readyOption: keyof RenderToPipeableStreamOptions =
      (userAgent && isbot(userAgent)) || routerContext.isSpaMode ? 'onAllReady' : 'onShellReady';
    let timeoutId: ReturnType<typeof setTimeout> | undefined = setTimeout(() => abort(), streamTimeout + 1000);

    const { pipe, abort } = renderToPipeableStream(
      <ServerRouter context={routerContext} url={request.url} nonce={nonce} />,
      {
        nonce,
        [readyOption]() {
          shellRendered = true;
          const body = new PassThrough({
            final(callback) { clearTimeout(timeoutId); timeoutId = undefined; callback(); },
          });
          responseHeaders.set('Content-Type', 'text/html');
          pipe(body);
          resolve(new Response(createReadableStreamFromReadable(body), { headers: responseHeaders, status: responseStatusCode }));
        },
        onShellError(error: unknown) { reject(error); },
        onError(error: unknown) {
          responseStatusCode = 500;
          if (shellRendered) console.error(`error: ${errorSummary(error)}`);
        },
      },
    );
  });
}
