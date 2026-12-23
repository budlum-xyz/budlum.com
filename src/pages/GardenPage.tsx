import '@fontsource/mako/400.css';
import { GardenApp } from '../garden/GardenApp';
import '../garden/garden.css';

/** The Garden section: an interface to the Garden app on this phone. It stores no data. */
export function GardenPage() {
  return <GardenApp />;
}
