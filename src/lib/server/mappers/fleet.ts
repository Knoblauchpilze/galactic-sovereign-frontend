import { ModelsFleetStatus } from '#lib/api/galactic-sovereign/client';
import type { DtosFleetDtoResponse } from '#lib/api/galactic-sovereign/client';
import { mapCoordinate } from './planet';

export function mapFleetOverview(fleets: DtosFleetDtoResponse[], playerPlanetIds: Set<string>) {
	return fleets.map((fleet) => {
		if (
			fleet.schedule.status !== ModelsFleetStatus.StatusOutbound &&
			fleet.schedule.status !== ModelsFleetStatus.StatusReturning
		) {
			throw new Error(`Unknown fleet status: ${fleet.schedule.status}`);
		}
		const returning = fleet.schedule.status === ModelsFleetStatus.StatusReturning;
		const nextEventAt = returning ? fleet.schedule.return_at : fleet.schedule.arrival_at;
		const eventTime = new Date(nextEventAt).getTime();
		if (!Number.isFinite(eventTime)) {
			throw new Error('Invalid fleet schedule');
		}
		return {
			id: fleet.id,
			mission: fleet.mission,
			status: fleet.schedule.status,
			foreign: !playerPlanetIds.has(fleet.source),
			destination: mapCoordinate(fleet.destination),
			shipCount: fleet.ships.reduce((total, ship) => total + ship.count, 0),
			nextEventAt,
			eventLabel: returning ? 'Return' : 'Arrival',
			remainingSeconds: Math.max(0, (eventTime - Date.now()) / 1000)
		};
	});
}
