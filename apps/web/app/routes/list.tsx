// The seminar list (S-02.01.01). The scaffold renders its heading only; the list itself is built by its work item.
export function meta() {
  return [{ title: 'Seminars' }];
}

export default function SeminarList() {
  return (
    <main>
      <h1>Upcoming seminars</h1>
    </main>
  );
}
