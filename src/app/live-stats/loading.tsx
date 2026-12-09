/** Instant skeleton shown while /live-stats renders on the server. */
export default function LiveStatsLoading() {
  const block = 'bg-slate-200/70 rounded-2xl animate-pulse';
  return (
    <div className="min-h-screen bg-[#f8fafc] p-4 sm:p-6 lg:p-8" aria-busy="true" aria-label="Loading live stats">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className={`${block} h-20`} />
        <div className={`${block} h-14`} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${block} h-24`} />
          ))}
        </div>
        <div className={`${block} h-[28rem]`} />
      </div>
    </div>
  );
}
