import { CitySelectionGrid } from '@/components/cities/CitySelectionGrid';

export default function HomePage() {
  return (
    <main className="mx-auto min-h-screen max-w-6xl space-y-8 px-6 py-12">
      <header className="space-y-3 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Virtual City Tour</h1>
        <p className="mx-auto max-w-2xl text-base text-muted-foreground">
          Pick a city below to launch your aerial drone, fly past famous landmarks, and discover fun
          facts along the way!
        </p>
      </header>

      <CitySelectionGrid />
    </main>
  );
}
