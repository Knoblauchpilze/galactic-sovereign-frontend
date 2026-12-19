import { fail } from '@sveltejs/kit';
import { mapCoordinate } from '#lib/server/mappers/planet';
import { mapBuildingActionOverview } from '#lib/server/mappers/building';
import { mapShipActionsOverview } from '#lib/server/mappers/ship';
import { deleteBuildingAction } from '#lib/server/planets';
import { getPlayerFleetOverview } from '#lib/server/players';
import type { Actions, PageServerLoad } from './$types';

export type PlanetOverview = {
	name: string;
	coordinates: string;
	usedFields: number;
	totalFields: number;
};

export const load: PageServerLoad = async ({ parent, params }) => {
	const { planet, planets, universe } = await parent();
	const fleets = await getPlayerFleetOverview(
		params.player,
		new Set(planets.map((planet) => planet.id)),
		universe.resources
	);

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
		fleets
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
