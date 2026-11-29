import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ButtonLink } from './Button';
import { Wordmark } from './Brand';

export function RouteError() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return (
    <main className="auth">
      <Wordmark size={28} />
      <h1 className="auth__title">{notFound ? 'This page is not here' : 'Something broke on this page'}</h1>
      <p className="muted">
        {notFound
          ? 'The link may be old or mistyped.'
          : 'Reload the page to try again. If it keeps happening, go back to the start.'}
      </p>
      <ButtonLink to="/" variant="primary" shape="pill" size="lg">
        Go to Lob
      </ButtonLink>
    </main>
  );
}
