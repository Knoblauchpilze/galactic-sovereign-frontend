<script lang="ts">
	import { DtosFleetMissionDto } from '#lib/api/galactic-sovereign/client';
	import { formatAmount } from '#lib/format';
	import type { PageData } from './$types';

	type FleetCreationStep = 'ships' | 'mission' | 'review';
	type CoordinateField = 'galaxy' | 'solar_system' | 'position';
	const stepNumbers: Record<FleetCreationStep, number> = { ships: 1, mission: 2, review: 3 };

	let { data }: { data: PageData } = $props();
	let step = $state<FleetCreationStep>('ships');
	let quantities: Record<string, number | undefined> = $state({});
	let mission = $state<DtosFleetMissionDto>(DtosFleetMissionDto.MissionColonize);
	let destination: Record<CoordinateField, number | undefined> = $state({
		galaxy: undefined,
		solar_system: undefined,
		position: undefined
	});
	let currentContext: string | undefined;
	const coordinateFields = $derived([
		{ key: 'galaxy' as const, label: 'Galaxy', limit: data.universe.topology.galaxies },
		{
			key: 'solar_system' as const,
			label: 'Solar system',
			limit: data.universe.topology.solar_systems
		},
		{ key: 'position' as const, label: 'Position', limit: data.universe.topology.orbits }
	]);
	const hasSelectedShips = $derived(
		data.ships.some((ship) => ship.available > 0 && (quantities[ship.id] ?? 0) > 0)
	);
	const hasValidDestination = $derived(
		coordinateFields.every(({ key, limit }) => {
			const value = destination[key];
			return value !== undefined && value >= 0 && value < limit;
		})
	);
	const canContinue = $derived(hasSelectedShips && (step === 'ships' || hasValidDestination));

	$effect(() => {
		const context = `${data.player}:${data.id}`;
		if (context !== currentContext) {
			currentContext = context;
			step = 'ships';
			quantities = {};
			mission = DtosFleetMissionDto.MissionColonize;
			destination = { galaxy: undefined, solar_system: undefined, position: undefined };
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
</script>

<main class="flex flex-col gap-4 px-6 py-6">
	<h1 class="text-white font-medium">Fleet creation (step {stepNumbers[step]}/3)</h1>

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
		</section>
	{/if}

	<div class="flex items-center justify-between gap-4">
		{#if step !== 'ships'}
			<button
				type="button"
				onclick={() => (step = step === 'review' ? 'mission' : 'ships')}
				class="px-4 py-1.5 bg-[#333] text-gray-400 border border-[#444] rounded text-sm font-medium cursor-pointer transition-colors hover:bg-[#444] hover:text-white"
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
			<button
				type="button"
				disabled={!hasSelectedShips || !hasValidDestination}
				class="ml-auto px-4 py-1.5 text-white border-0 rounded text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed enabled:cursor-pointer {hasSelectedShips &&
				hasValidDestination
					? 'bg-green-600 hover:enabled:bg-green-400 active:enabled:bg-green-600'
					: 'bg-red-800 hover:enabled:bg-red-400 active:enabled:bg-red-600'}"
			>
				Send fleet
			</button>
		{/if}
	</div>
</main>
