import { ButtonLink } from '../components/Button';
import { Title } from '../components/Title';

export function NotFound() {
  return (
    <div className="page page--narrow">
      <Title>Not found · Lob</Title>
      <div className="state">
        <p className="eyebrow">404</p>
        <h1 className="page-title">This page is not here.</h1>
        <p className="state__text">The link may be old or mistyped. Club pages live at /c/ and the club’s name.</p>
        <ButtonLink to="/" variant="primary" shape="pill">
          Go to Lob
        </ButtonLink>
      </div>
    </div>
  );
}
