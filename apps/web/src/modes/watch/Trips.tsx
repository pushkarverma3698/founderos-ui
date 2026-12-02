import { mapLink } from "@founderos/contract";
import { duration, when } from "./tripFormat.js";
import { useTrips } from "./useTrips.js";
import "./trips.css";

const platform = () => (/Android/i.test(navigator.userAgent) ? "android" : "other");

/** Where the car was left, and the last drives. The phone reports them over the car's Bluetooth; they stay on the phone and the BFF. */
export function Trips() {
  const list = useTrips();
  if (!list) return null;
  const { parked, trips } = list;
  return (
    <section className="trips" data-testid="trips" aria-label="Drive log">
      <h2 className="trips__title">Drive log</h2>
      {parked ? (
        <p className="trips__park" data-testid="park-spot">
          <span>Parked {when(parked.at)}</span>
          <a className="trips__map" data-testid="park-link" href={mapLink(parked, platform())} target="_blank" rel="noreferrer">
            Open map
          </a>
        </p>
      ) : (
        <p className="trips__empty" data-testid="park-spot">No park spot yet. It appears after your phone leaves the car's Bluetooth.</p>
      )}
      {trips.length > 0 && (
        <ul className="trips__list" data-testid="trip-list">
          {trips.slice(0, 10).map((t) => (
            <li key={t.id} className="trips__row" data-testid="trip-row">
              <span>{when(t.startedAt)}</span>
              <span className="trips__dur">{duration(t)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
