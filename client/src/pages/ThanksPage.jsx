import { Link, useParams } from 'react-router-dom';
import { Icon } from '../components/Icon.jsx';

export default function ThanksPage() {
  const { id } = useParams();
  return (
    <div className="thanks">
      <span className="thanks-tick"><Icon name="check" size={30} /></span>
      <h1>Your story is with the editors</h1>
      <p>They'll review it for the next issue and email you if anything needs changing.</p>
      <div className="ref-box">
        <span className="quiet small">Your reference</span>
        <strong>{id}</strong>
      </div>
      <Link to="/" className="btn primary">Send another story</Link>
    </div>
  );
}
