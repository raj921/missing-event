export default function EventsLoading() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-headline-phone font-light md:text-headline">
        Events
      </h1>
      <p role="status" className="sr-only">
        Loading events
      </p>
      <div
        aria-hidden
        className="flex flex-col gap-4 md:flex-row md:justify-between"
      >
        <div className="h-12 rounded-sm bg-border md:order-last md:h-5 md:w-1/2" />
        <div className="h-11 w-3/4 rounded-sm bg-border md:h-5 md:w-3/8" />
      </div>
      <ul aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <li
            key={i}
            className="flex flex-col gap-2 border-t py-5 lg:h-14 lg:flex-row lg:items-center lg:gap-8 lg:px-4 lg:py-0"
          >
            <div className="h-3 w-1/2 rounded-sm bg-border lg:w-68" />
            <div className="h-3 w-2/3 rounded-sm bg-border lg:w-72" />
            <div className="h-3 w-1/3 rounded-sm bg-border lg:w-40" />
          </li>
        ))}
      </ul>
    </div>
  )
}
