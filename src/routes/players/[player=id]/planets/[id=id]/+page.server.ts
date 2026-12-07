import { error, fail } from '@sveltejs/kit';
import { ModelsFleetStatus } from '#lib/api/galactic-sovereign/client';
import { mapCoordinate } from '#lib/server/mappers/planet';
import { mapBuildingActionOverview } from '#lib/server/mappers/building';
import { mapShipActionsOverview } from '#lib/server/mappers/ship';
import { deleteBuildingAction } from '#lib/server/planets';
import { getPlayerFleets } from '#lib/server/players';
import type { Actions, PageServerLoad } from './$types';

export type PlanetOverview = {
	name: string;
	coordinates: string;
	usedFields: number;
	totalFields: number;
};

export const load: PageServerLoad = async ({ parent, params }) => {
	const { planet, planets, universe } = await parent();
	const fleets = await getPlayerFleets(params.player);
	if (fleets === null) {
		error(502, 'Invalid player fleets response');
	}
	const playerPlanetIds = new Set(planets.map((planet) => planet.id));

	const overview: PlanetOverview = {
		name: planet.name,
		coordinates: mapCoordinate(planet.coordinate),
		usedFields: planet.buildings.reduce((total, building) => total + building.level, 0),
		totalFields: planet.fields
	};

	return {
		overview,
		buildingAction: mapBuildingActionOverview(planet, universe),
		shipActions: mapShipActionsOverview(planet, universe),
		fleets: fleets.map((fleet) => {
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
		})
	};
};

export const actions: Actions = {
	cancel: async ({ params }) => {
		const result = await deleteBuildingAction(params.id);

		if (!result.success) {
			return fail(500, { reason: result.reason });
		}

		return { success: true };
	}
};
