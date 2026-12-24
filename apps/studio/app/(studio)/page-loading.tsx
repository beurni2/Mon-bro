// What a page shows while it's read (studio §15; ux §22): the shape of what comes, a list, a record
// beside its actions or a form, with nothing to press. A screen reader hears the words alone.
const ROWS = [0, 1, 2, 3];

export function PageLoading({ words, shape }: { readonly words: string; readonly shape: "list" | "record" | "form" }) {
  return (
    <div className="loading" role="status">
      <p className="visually-hidden">{words}</p>
      <div className="page-head" aria-hidden="true">
        <span className="bone title" />
      </div>
      <div aria-hidden="true">{shape === "list" ? <List /> : shape === "record" ? <Record /> : <Form />}</div>
    </div>
  );
}

const List = () => (
  <div className="bone-rows">
    {ROWS.map((row) => (
      <div key={row}>
        <span className="bone half" />
      </div>
    ))}
  </div>
);

const Record = () => (
  <div className="record">
    <div className="record-main stack">
      <span className="bone short" />
      <span className="bone wide" />
      <span className="bone wide" />
      <span className="bone half" />
    </div>
    <div className="record-actions stack">
      <span className="bone short" />
      <span className="bone field" />
      <span className="bone field" />
    </div>
  </div>
);

const Form = () => (
  <div className="edit-form stack">
    {ROWS.slice(2).map((row) => (
      <div key={row} className="stack">
        <span className="bone short" />
        <span className="bone field" />
      </div>
    ))}
  </div>
);
