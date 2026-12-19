import { fail } from '@sveltejs/kit';
import { DtosFleetMissionDto } from '#lib/api/galactic-sovereign/client';
import type {
	DtosFleetResourceDtoRequest,
	DtosFleetShipDtoRequest
} from '#lib/api/galactic-sovereign/client';
import { mapPlanetShips } from '#lib/server/mappers/ship';
import { createFleet } from '#lib/server/planets';
import { getPlayerFleetOverview } from '#lib/server/players';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, params }) => {
	const { planet, planets, universe } = await parent();
	const fleets = await getPlayerFleetOverview(
		params.player,
		new Set(planets.map((planet) => planet.id)),
		universe.resources
	);

	return {
		fleets,
		ships: mapPlanetShips(planet, universe).map(({ id, name, available }) => ({
			id,
			name,
			available
		}))
	};
};

export const actions: Actions = {
	send: async ({ request, params }) => {
		const form = await request.formData();
		const mission = form.get('mission');
		const coordinates = ['galaxy', 'solar_system', 'position'].map((name) => {
			const value = form.get(name);
			return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
		});
		const [galaxy, solar_system, position] = coordinates;
		const shipIds = form.getAll('ship');
		const counts = form.getAll('count');
		const resourceIds = form.getAll('resource');
		const amounts = form.getAll('amount');

		if (
			(mission !== DtosFleetMissionDto.MissionColonize &&
				mission !== DtosFleetMissionDto.MissionTransport) ||
			coordinates.some((value) => !Number.isSafeInteger(value) || value < 0) ||
			shipIds.length === 0 ||
			shipIds.length !== counts.length ||
			resourceIds.length !== amounts.length
		) {
			return fail(400, { message: 'Invalid fleet selection. Please review your choices.' });
		}

		const ships: DtosFleetShipDtoRequest[] = [];
		const seen = new Set<string>();
		for (let i = 0; i < shipIds.length; i++) {
			const ship = shipIds[i];
			const count = counts[i];
			if (
				typeof ship !== 'string' ||
				!ship ||
				seen.has(ship) ||
				typeof count !== 'string' ||
				!/^\d+$/.test(count) ||
				!Number.isSafeInteger(Number(count)) ||
				Number(count) < 1
			) {
				return fail(400, { message: 'Invalid fleet selection. Please review your choices.' });
			}
			seen.add(ship);
			ships.push({ ship, count: Number(count) });
		}

		const resources: DtosFleetResourceDtoRequest[] = [];
		const seenResources = new Set<string>();
		for (let i = 0; i < resourceIds.length; i++) {
			const resource = resourceIds[i];
			const amount = amounts[i];
			if (
				typeof resource !== 'string' ||
				!resource ||
				seenResources.has(resource) ||
				typeof amount !== 'string' ||
				!/^\d+$/.test(amount) ||
				!Number.isSafeInteger(Number(amount)) ||
				Number(amount) < 1
			) {
				return fail(400, { message: 'Invalid fleet selection. Please review your choices.' });
			}
			seenResources.add(resource);
			resources.push({ resource, amount: Number(amount) });
		}

		const result = await createFleet(params.id, {
			mission,
			destination: { galaxy, solar_system, position },
			ships,
			resources
		});
		if (!result.success) {
			return fail(500, {
				message:
					'Could not confirm whether the fleet was sent. Check its status before trying again.'
			});
		}

		return { success: true };
	}
};
