// The small uppercase heading over a group of items ("FOLDERS 2", "FILES 3"),
// with the group's own controls on the right. Used wherever a page lists
// folders and what is in them (Documents Vault, Restaurants), so they look
// the same.
export default function GroupHeader({ id, title, count, children }) {
  return <div className="group-header">
    <h2 id={id} className="group-heading">{title} <span>{count}</span></h2>
    {children && <div className="group-header-actions">{children}</div>}
  </div>;
}
