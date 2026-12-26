export default function Loading() {
  return (
    <div className="flex flex-col gap-12">
      <p role="status" className="sr-only">
        Loading
      </p>
      <div aria-hidden className="flex flex-col gap-3">
        <div className="h-10 w-3/4 rounded-sm bg-border md:w-1/2" />
        <div className="h-10 w-1/2 rounded-sm bg-border md:w-1/3" />
      </div>
      <ul aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <li key={i} className="flex flex-col gap-2 border-t py-5">
            <div className="h-3 w-1/2 rounded-sm bg-border" />
            <div className="h-3 w-1/3 rounded-sm bg-border" />
          </li>
        ))}
      </ul>
    </div>
  )
}
