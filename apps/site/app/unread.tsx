/** A section the page couldn't read: what it is, and when to come back. Never « aucun ». */
export function Unread({
  heading,
  title,
  body,
}: {
  readonly heading: string;
  readonly title: string;
  readonly body: string;
}) {
  return (
    <section className="section">
      <h2>{heading}</h2>
      <div className="told">
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
    </section>
  );
}
