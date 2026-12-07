import { error } from '@sveltejs/kit';
import { getPlayer } from '#lib/server/players';
import { getSolarSystem, getUniverse } from '#lib/server/universes';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url }) => {
	const galaxyParam = url.searchParams.get('galaxy');
	const solarSystemParam = url.searchParams.get('solarSystem');
	if (
		galaxyParam === null ||
		solarSystemParam === null ||
		!/^\d+$/.test(galaxyParam) ||
		!/^\d+$/.test(solarSystemParam)
	) {
		error(400, 'Invalid solar system coordinates');
	}

	const galaxy = Number(galaxyParam);
	const solarSystem = Number(solarSystemParam);
	const player = await getPlayer(params.player);
	if (!player) {
		error(404, 'Player not found');
	}

	const universe = await getUniverse(player.universe);
	if (!universe) {
		error(404, 'Universe not found');
	}

	if (
		!Number.isSafeInteger(galaxy) ||
		!Number.isSafeInteger(solarSystem) ||
		galaxy >= universe.topology.galaxies ||
		solarSystem >= universe.topology.solar_systems
	) {
		error(400, 'Solar system coordinates out of bounds');
	}

	const result = await getSolarSystem(universe.id, galaxy, solarSystem);
	if (!result) {
		error(404, 'Solar system not found');
	}
	if (
		!Array.isArray(result.planets) ||
		result.planets.some(
			(planet) =>
				!Number.isInteger(planet.position) ||
				planet.position < 0 ||
				planet.position >= universe.topology.orbits
		)
	) {
		error(502, 'Invalid solar system data');
	}

	return Response.json({ occupiedPositions: result.planets.map((planet) => planet.position) });
};
