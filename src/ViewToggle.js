// The List / Cards switch beside a group heading (see GroupHeader.js), shared
// by Documents Vault and Restaurants so it looks and works the same.
import { GridIcon, ListIcon } from './icons';

export default function ViewToggle({ viewMode, onChange }) {
  return <div className="view-toggle" role="group" aria-label="Layout">
    <button type="button" className={`view-toggle-btn${viewMode === 'list' ? ' active' : ''}`} aria-pressed={viewMode === 'list'}
      onClick={() => onChange('list')} title="List" aria-label="List view"><ListIcon /></button>
    <button type="button" className={`view-toggle-btn${viewMode === 'grid' ? ' active' : ''}`} aria-pressed={viewMode === 'grid'}
      onClick={() => onChange('grid')} title="Cards" aria-label="Card view"><GridIcon /></button>
  </div>;
}
