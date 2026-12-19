<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import { DtosFleetMissionDto } from '#lib/api/galactic-sovereign/client';
	import { formatAmount, formatDuration } from '#lib/format';
	import FleetList from '../FleetList.svelte';
	import type { PageData } from './$types';

	type FleetCreationStep = 'ships' | 'mission' | 'review';
	type CoordinateField = 'galaxy' | 'solar_system' | 'position';
	type Occupancy =
		| { status: 'idle' }
		| { status: 'loading'; key: string }
		| { status: 'loaded'; key: string; positions: number[] }
		| { status: 'error'; key: string };
	const stepNumbers: Record<FleetCreationStep, number> = { ships: 1, mission: 2, review: 3 };

	let { data }: { data: PageData } = $props();
	let step = $state<FleetCreationStep>('ships');
	let quantities: Record<string, number | undefined> = $state({});
	let cargo: Record<string, number | undefined> = $state({});
	let cargoAdjusted = $state(false);
	let mission = $state<DtosFleetMissionDto>(DtosFleetMissionDto.MissionColonize);
	let destination: Record<CoordinateField, number | undefined> = $state({
		galaxy: undefined,
		solar_system: undefined,
		position: undefined
	});
	let currentContext: string | undefined;
	let occupancy = $state<Occupancy>({ status: 'idle' });
	let retryLookup = $state(0);
	let submitMessage = $state('');
	let sentMessage = $state('');
	const coordinateFields = $derived([
		{ key: 'galaxy' as const, label: 'Galaxy', limit: data.universe.topology.galaxies },
		{
			key: 'solar_system' as const,
			label: 'Solar system',
			limit: data.universe.topology.solar_systems
		},
		{ key: 'position' as const, label: 'Position', limit: data.universe.topology.orbits }
	]);
	const cargoResources = $derived(
		data.planet.resources.map((resource) => ({
			id: resource.resource,
			name:
				data.universe.resources.find((definition) => definition.id === resource.resource)?.name ??
				'Unknown',
			available: Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(resource.amount)))
		}))
	);
	const selectedCargo = $derived(
		cargoResources.filter((resource) => (cargo[resource.id] ?? 0) > 0)
	);
	const hasSelectedShips = $derived(
		data.ships.some((ship) => ship.available > 0 && (quantities[ship.id] ?? 0) > 0)
	);
	const totalCargoSpace = $derived(
		data.universe.ships.reduce((total, ship) => total + ship.cargo * (quantities[ship.id] ?? 0), 0)
	);
	const remainingCargoSpace = $derived(
		Math.max(
			0,
			totalCargoSpace -
				cargoResources.reduce((total, resource) => total + (cargo[resource.id] ?? 0), 0)
		)
	);
	const hasValidDestination = $derived(
		coordinateFields.every(({ key, limit }) => {
			const value = destination[key];
			return value !== undefined && value >= 0 && value < limit;
		})
	);
	const lookupKey = $derived(
		destination.galaxy === undefined || destination.solar_system === undefined
			? undefined
			: `${data.player}:${data.id}:${destination.galaxy}:${destination.solar_system}:${retryLookup}`
	);
	const isSource = $derived(
		hasValidDestination &&
			destination.galaxy === data.planet.coordinate.galaxy &&
			destination.solar_system === data.planet.coordinate.solar_system &&
			destination.position === data.planet.coordinate.position
	);
	const flightSeconds = $derived.by(() => {
		const { galaxy, solar_system, position } = destination;
		if (
			!hasSelectedShips ||
			!hasValidDestination ||
			isSource ||
			galaxy === undefined ||
			solar_system === undefined ||
			position === undefined
		) {
			return undefined;
		}

		const selectedShips = data.universe.ships.filter((ship) => (quantities[ship.id] ?? 0) > 0);
		if (selectedShips.some((ship) => !Number.isFinite(ship.base_speed) || ship.base_speed <= 0)) {
			throw new Error('Invalid ship speed');
		}
		const speed = Math.min(...selectedShips.map((ship) => ship.base_speed));
		const source = data.planet.coordinate;
		// Matches the backend's coordinate distance and fleet flight duration.
		const distance =
			source.galaxy !== galaxy
				? 20_000 * Math.abs(source.galaxy - galaxy)
				: source.solar_system !== solar_system
					? 2700 + 95 * Math.abs(source.solar_system - solar_system)
					: source.position !== position
						? 1000 + 5 * Math.abs(source.position - position)
						: 5;

		return Math.floor(10 + 3500 * Math.sqrt((10 * distance) / speed));
	});
	const isOccupied = $derived(
		occupancy.status === 'loaded' &&
			occupancy.key === lookupKey &&
			destination.position !== undefined &&
			occupancy.positions.includes(destination.position)
	);
	const canUseDestination = $derived(
		hasValidDestination &&
			!isSource &&
			occupancy.status === 'loaded' &&
			occupancy.key === lookupKey &&
			(mission === DtosFleetMissionDto.MissionTransport ? isOccupied : !isOccupied)
	);
	const canContinue = $derived(hasSelectedShips && (step === 'ships' || canUseDestination));

	$effect(() => {
		const context = `${data.player}:${data.id}`;
		if (context !== currentContext) {
			currentContext = context;
			resetWizard();
			submitMessage = '';
			sentMessage = '';
		}
	});

	$effect(() => {
		for (const ship of data.ships) {
			const quantity = quantities[ship.id];
			if (quantity !== undefined && quantity > ship.available) {
				quantities[ship.id] = ship.available;
			}
		}
	});

	$effect(() => {
		let remaining = totalCargoSpace;
		for (const resource of cargoResources) {
			const amount = cargo[resource.id];
			if (amount !== undefined) {
				const capped = Math.min(amount, resource.available, Math.max(0, remaining));
				if (capped !== amount) {
					cargo[resource.id] = capped || undefined;
					cargoAdjusted = true;
				}
				remaining -= capped;
			}
		}
	});

	$effect(() => {
		const key = lookupKey;
		const galaxy = destination.galaxy;
		const solarSystem = destination.solar_system;
		const player = data.player;
		const planet = data.id;
		const orbitCount = data.universe.topology.orbits;

		if (key === undefined || galaxy === undefined || solarSystem === undefined) {
			occupancy = { status: 'idle' };
			return;
		}

		const controller = new AbortController();
		occupancy = { status: 'loading', key };
		const timer = window.setTimeout(async () => {
			try {
				const params = new URLSearchParams({
					galaxy: String(galaxy),
					solarSystem: String(solarSystem)
				});
				const path = resolve('/players/[player=id]/planets/[id=id]/fleets/occupancy', {
					player,
					id: planet
				});
				const response = await fetch(`${path}?${params}`, { signal: controller.signal });
				if (!response.ok) {
					throw new Error(`Solar system lookup failed: ${response.status}`);
				}
				const result: { occupiedPositions: number[] } = await response.json();
				if (
					!Array.isArray(result.occupiedPositions) ||
					result.occupiedPositions.some(
						(position) => !Number.isInteger(position) || position < 0 || position >= orbitCount
					)
				) {
					throw new Error('Invalid solar system occupancy data');
				}
				if (!controller.signal.aborted) {
					occupancy = { status: 'loaded', key, positions: result.occupiedPositions };
				}
			} catch (error) {
				if (!controller.signal.aborted) {
					console.error('Failed to check destination occupancy', error);
					occupancy = { status: 'error', key };
				}
			}
		}, 300);

		return () => {
			window.clearTimeout(timer);
			controller.abort();
		};
	});

	function resetWizard() {
		step = 'ships';
		quantities = {};
		cargo = {};
		cargoAdjusted = false;
		mission = DtosFleetMissionDto.MissionColonize;
		destination = { galaxy: undefined, solar_system: undefined, position: undefined };
	}

	const submitFleet: SubmitFunction<{ success: boolean }, { message: string }> = () => {
		const context = `${data.player}:${data.id}`;
		submitMessage = '';
		sentMessage = '';

		return async ({ result, update }) => {
			if (context !== `${data.player}:${data.id}`) return;

			if (result.type === 'success') {
				resetWizard();
				sentMessage = 'Fleet sent successfully.';
				try {
					await update();
				} catch (error) {
					console.error('Failed to refresh planet data after sending fleet', error);
					submitMessage = 'Fleet sent, but planet data could not be refreshed. Reload the page.';
				}
			} else if (result.type === 'failure') {
				submitMessage = result.data?.message ?? 'Could not send the fleet. Please try again.';
			} else if (result.type === 'error') {
				console.error('Fleet submission failed', result.error);
				submitMessage =
					'Could not confirm whether the fleet was sent. Check its status before trying again.';
			} else {
				await update();
			}
		};
	};

	function sanitizeQuantityInput(
		ship: PageData['ships'][number],
		event: Event & { currentTarget: HTMLInputElement }
	) {
		const digitsOnly = event.currentTarget.value.replace(/\D/g, '');
		const capped = digitsOnly ? Math.min(Number(digitsOnly), ship.available) : undefined;
		event.currentTarget.value = capped?.toString() ?? '';
		quantities[ship.id] = capped;
	}

	function sanitizeCoordinateInput(
		field: CoordinateField,
		limit: number,
		event: Event & { currentTarget: HTMLInputElement }
	) {
		const digitsOnly = event.currentTarget.value.replace(/\D/g, '');
		const value =
			digitsOnly && limit > 0 ? Math.min(limit, Math.max(1, Number(digitsOnly))) : undefined;
		event.currentTarget.value = value?.toString() ?? '';
		destination[field] = value === undefined ? undefined : value - 1;
	}

	function sanitizeCargoInput(
		resource: (typeof cargoResources)[number],
		event: Event & { currentTarget: HTMLInputElement }
	) {
		const digitsOnly = event.currentTarget.value.replace(/\D/g, '');
		const otherCargo = cargoResources.reduce(
			(total, item) => total + (item.id === resource.id ? 0 : (cargo[item.id] ?? 0)),
			0
		);
		const limit = Math.min(resource.available, Math.max(0, totalCargoSpace - otherCargo));
		const amount = digitsOnly ? Math.min(Number(digitsOnly), limit) : 0;
		cargo[resource.id] = amount > 0 ? amount : undefined;
		event.currentTarget.value = cargo[resource.id]?.toString() ?? '';
		cargoAdjusted = false;
	}
</script>

{#snippet flightTimes()}
	{#if flightSeconds !== undefined}
		<div class="flex flex-col gap-1 text-gray-400 text-sm">
			<p>Flight time: <span class="text-white">{formatDuration(flightSeconds)}</span></p>
			<p>Total flight time: <span class="text-white">{formatDuration(2 * flightSeconds)}</span></p>
		</div>
	{/if}
{/snippet}

<main class="flex flex-col gap-4 px-6 py-6">
	<section class="bg-[#2a2a27] border border-[#444] rounded">
		<FleetList fleets={data.fleets} compact />
	</section>

	<h1 class="text-white font-medium">Fleet creation (step {stepNumbers[step]}/3)</h1>
	{#if sentMessage}
		<p
			role="status"
			class="px-4 py-3 bg-green-900/30 border border-green-600 rounded text-green-200 text-sm"
		>
			{sentMessage}
		</p>
	{/if}
	{#if submitMessage}
		<p
			role="alert"
			class="px-4 py-3 bg-red-900/30 border border-red-600 rounded text-red-200 text-sm"
		>
			{submitMessage}
		</p>
	{/if}

	{#if step === 'ships'}
		{#each data.ships as ship (ship.id)}
			<div
				class="flex items-center justify-between px-5 py-4 bg-[#2a2a27] border border-[#444] rounded"
			>
				<div class="flex items-baseline gap-2">
					<span class="text-white font-medium capitalize">{ship.name}</span>
					<span class="text-gray-400 text-xs uppercase tracking-wider">
						{formatAmount(ship.available)} available
					</span>
				</div>
				<input
					type="text"
					name="count"
					inputmode="numeric"
					pattern="[0-9]*"
					placeholder="Count"
					aria-label="Count for {ship.name}"
					value={quantities[ship.id] ?? ''}
					oninput={(event) => sanitizeQuantityInput(ship, event)}
					disabled={ship.available === 0}
					class="w-20 px-2 py-1.5 bg-white border border-[#444] rounded text-black text-sm text-center focus:outline-none focus:border-gray-400 disabled:opacity-50 disabled:cursor-not-allowed"
				/>
			</div>
		{/each}
	{:else if step === 'mission'}
		<div class="flex flex-wrap items-center justify-between gap-4">
			<label class="flex items-center gap-3 text-gray-400 text-sm font-medium">
				Fleet mission
				<select
					name="mission"
					bind:value={mission}
					class="px-3 py-2 bg-[#333] text-white border border-[#444] rounded text-sm cursor-pointer"
				>
					<option value={DtosFleetMissionDto.MissionColonize}>Colonize</option>
					<option value={DtosFleetMissionDto.MissionTransport}>Transport</option>
				</select>
			</label>
			<fieldset class="flex flex-wrap items-center gap-3">
				<legend class="text-gray-400 text-sm font-medium">Destination</legend>
				{#each coordinateFields as field (field.key)}
					{@const coordinate = destination[field.key]}
					<label class="flex items-center gap-2 text-gray-400 text-sm font-medium">
						{field.label}
						<input
							type="text"
							name={field.key}
							inputmode="numeric"
							pattern="[0-9]*"
							placeholder="1–{field.limit}"
							value={coordinate === undefined ? '' : coordinate + 1}
							oninput={(event) => sanitizeCoordinateInput(field.key, field.limit, event)}
							disabled={field.limit < 1}
							class="w-20 px-2 py-1.5 bg-white border border-[#444] rounded text-black text-sm text-center focus:outline-none focus:border-gray-400 disabled:opacity-50 disabled:cursor-not-allowed"
						/>
					</label>
				{/each}
			</fieldset>
		</div>
		<div aria-live="polite" class="text-sm">
			{#if lookupKey === undefined || destination.position === undefined}
				<p class="text-gray-400">Enter a destination to check its availability.</p>
			{:else if !hasValidDestination}
				<p class="text-red-400">The destination coordinates are outside the universe bounds.</p>
			{:else if occupancy.status === 'error' && occupancy.key === lookupKey}
				<p class="text-red-400">Could not check the destination. Please try again.</p>
				<button
					type="button"
					onclick={() => (retryLookup += 1)}
					class="mt-1 text-gray-300 underline cursor-pointer hover:text-white"
				>
					Retry
				</button>
			{:else if occupancy.status !== 'loaded' || occupancy.key !== lookupKey}
				<p class="text-gray-400">Checking destination...</p>
			{:else if isSource}
				<p class="text-red-400">The destination must be different from the source planet.</p>
			{:else if mission === DtosFleetMissionDto.MissionTransport && !isOccupied}
				<p class="text-red-400">This position is empty. Transport requires a destination planet.</p>
			{:else if mission === DtosFleetMissionDto.MissionColonize && isOccupied}
				<p class="text-red-400">
					A planet is already here. Colonization requires an empty position.
				</p>
			{:else}
				<p class="text-green-400">{isOccupied ? 'Planet found.' : 'Position is empty.'}</p>
			{/if}
		</div>
		{@render flightTimes()}
		<fieldset class="flex flex-col gap-3">
			<legend class="text-gray-400 text-sm font-medium">Cargo</legend>
			<p class="text-gray-400 text-sm">
				Total cargo space: <span class="text-white">{formatAmount(totalCargoSpace)}</span>
			</p>
			<p class="text-gray-400 text-sm">
				Remaining cargo space: <span class="text-white">{formatAmount(remainingCargoSpace)}</span>
			</p>
			{#if cargoAdjusted}
				<p role="status" class="text-amber-400 text-sm">
					Cargo amounts were reduced to fit the available resources or cargo space.
				</p>
			{/if}
			{#each cargoResources as resource (resource.id)}
				<label
					class="flex items-center justify-between gap-4 px-5 py-4 bg-[#2a2a27] border border-[#444] rounded"
				>
					<span class="flex items-baseline gap-2">
						<span class="text-white font-medium capitalize">{resource.name}</span>
						<span class="text-gray-400 text-xs uppercase tracking-wider">
							{formatAmount(resource.available)} available
						</span>
					</span>
					<input
						type="text"
						inputmode="numeric"
						pattern="[0-9]*"
						placeholder="Amount"
						aria-label="Cargo amount for {resource.name}"
						value={cargo[resource.id] ?? ''}
						oninput={(event) => sanitizeCargoInput(resource, event)}
						disabled={resource.available === 0}
						class="w-20 px-2 py-1.5 bg-white border border-[#444] rounded text-black text-sm text-center focus:outline-none focus:border-gray-400 disabled:opacity-50 disabled:cursor-not-allowed"
					/>
				</label>
			{/each}
		</fieldset>
	{:else}
		<section class="flex flex-col gap-3 px-5 py-4 bg-[#2a2a27] border border-[#444] rounded">
			<h2 class="text-white font-medium">Fleet summary</h2>
			<p class="text-gray-400 text-sm">
				Fleet mission: <span class="text-white capitalize">{mission}</span>
			</p>
			<p class="text-gray-400 text-sm">
				Destination:
				<span class="text-white">
					{coordinateFields
						.map(({ key }) => {
							const value = destination[key];
							return value === undefined ? '–' : value + 1;
						})
						.join(':')}
				</span>
			</p>
			{@render flightTimes()}
			<div class="flex flex-wrap gap-3">
				<section class="w-fit rounded border border-[#444] bg-[#333] px-3 py-2">
					<h3 class="text-gray-400 text-xs font-medium uppercase tracking-wider">Ships</h3>
					<ul class="mt-1 flex flex-col gap-1">
						{#each data.ships as ship (ship.id)}
							{#if (quantities[ship.id] ?? 0) > 0}
								<li class="text-white text-sm">
									<span class="capitalize">{ship.name}</span>: {formatAmount(
										quantities[ship.id] ?? 0
									)}
								</li>
							{/if}
						{/each}
					</ul>
				</section>
				<section class="w-fit rounded border border-[#444] bg-[#333] px-3 py-2">
					<h3 class="text-gray-400 text-xs font-medium uppercase tracking-wider">Cargo</h3>
					{#if selectedCargo.length === 0}
						<p class="mt-1 text-gray-400 text-sm">No cargo</p>
					{:else}
						<ul class="mt-1 flex flex-col gap-1">
							{#each selectedCargo as resource (resource.id)}
								<li class="text-white text-sm">
									<span class="capitalize">{resource.name}</span>: {formatAmount(
										cargo[resource.id] ?? 0
									)}
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			</div>
		</section>
	{/if}

	<div class="flex items-center justify-between gap-4">
		{#if step !== 'ships'}
			<button
				type="button"
				onclick={() => (step = step === 'review' ? 'mission' : 'ships')}
				class="px-4 py-1.5 bg-[#333] text-gray-400 border border-[#444] rounded text-sm font-medium transition-colors enabled:cursor-pointer enabled:hover:bg-[#444] enabled:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed"
			>
				Back
			</button>
		{/if}
		{#if step !== 'review'}
			<button
				type="button"
				disabled={!canContinue}
				onclick={() => (step = step === 'ships' ? 'mission' : 'review')}
				class="ml-auto px-4 py-1.5 text-white border-0 rounded text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed enabled:cursor-pointer {canContinue
					? 'bg-green-600 hover:enabled:bg-green-400 active:enabled:bg-green-600'
					: 'bg-red-800 hover:enabled:bg-red-400 active:enabled:bg-red-600'}"
			>
				Next
			</button>
		{:else}
			<form method="POST" action="?/send" class="ml-auto" use:enhance={submitFleet}>
				<input type="hidden" name="mission" value={mission} />
				{#each coordinateFields as field (field.key)}
					<input type="hidden" name={field.key} value={destination[field.key] ?? ''} />
				{/each}
				{#each data.ships as ship (ship.id)}
					{#if (quantities[ship.id] ?? 0) > 0}
						<input type="hidden" name="ship" value={ship.id} />
						<input type="hidden" name="count" value={quantities[ship.id]} />
					{/if}
				{/each}
				{#each selectedCargo as resource (resource.id)}
					<input type="hidden" name="resource" value={resource.id} />
					<input type="hidden" name="amount" value={cargo[resource.id]} />
				{/each}
				<button
					type="submit"
					disabled={!hasSelectedShips || !canUseDestination}
					class="px-4 py-1.5 text-white border-0 rounded text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed enabled:cursor-pointer {hasSelectedShips &&
					canUseDestination
						? 'bg-green-600 hover:enabled:bg-green-400 active:enabled:bg-green-600'
						: 'bg-red-800 hover:enabled:bg-red-400 active:enabled:bg-red-600'}"
				>
					Send fleet
				</button>
			</form>
		{/if}
	</div>
</main>
