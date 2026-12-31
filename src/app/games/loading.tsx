import { Skeleton } from '@/components/ui/skeleton';
import { Card } from '@/components/ui/card';
import { LoadingMark } from '@/components/shared/loading-mark';

export default function GamesLoading() {
  return (
    <section className="container py-8 md:py-12">
      <div className="mb-8 text-center">
        <LoadingMark className="mb-5" />
        <Skeleton className="mx-auto h-4 w-20" />
        <Skeleton className="mx-auto mt-3 h-10 w-1/3" />
        <Skeleton className="mx-auto mt-3 h-5 w-2/3" />
      </div>

      <Card className="panel mb-8 rounded-2xl p-4">
        <div className="flex flex-col justify-center gap-4 sm:flex-row sm:flex-wrap">
          <Skeleton className="h-10 min-w-[180px] flex-1" />
          <Skeleton className="h-10 min-w-[180px] flex-1" />
          <Skeleton className="h-10 min-w-[180px] flex-1" />
        </div>
      </Card>

      <Skeleton className="mb-6 h-4 w-24" />

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 9 }).map((_, index) => (
          <div key={index} className="panel-solid overflow-hidden rounded-2xl">
            <Skeleton className="aspect-video w-full rounded-none" />
            <div className="space-y-3 p-4">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
