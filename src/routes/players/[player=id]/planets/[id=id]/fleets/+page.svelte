<script lang="ts">
	import { DtosFleetMissionDto } from '#lib/api/galactic-sovereign/client';
	import { formatAmount } from '#lib/format';
	import type { PageData } from './$types';

	type FleetCreationStep = 'ships' | 'mission' | 'review';
	const stepNumbers: Record<FleetCreationStep, number> = { ships: 1, mission: 2, review: 3 };

	let { data }: { data: PageData } = $props();
	let step = $state<FleetCreationStep>('ships');
	let quantities: Record<string, number | undefined> = $state({});
	let mission = $state<DtosFleetMissionDto>(DtosFleetMissionDto.MissionColonize);
	let currentContext: string | undefined;
	const hasSelectedShips = $derived(
		data.ships.some((ship) => ship.available > 0 && (quantities[ship.id] ?? 0) > 0)
	);

	$effect(() => {
		const context = `${data.player}:${data.id}`;
		if (context !== currentContext) {
			currentContext = context;
			step = 'ships';
			quantities = {};
			mission = DtosFleetMissionDto.MissionColonize;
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
	{:else}
		<section class="flex flex-col gap-3 px-5 py-4 bg-[#2a2a27] border border-[#444] rounded">
			<h2 class="text-white font-medium">Fleet summary</h2>
			<p class="text-gray-400 text-sm">
				Fleet mission: <span class="text-white capitalize">{mission}</span>
			</p>
			<ul class="flex flex-col gap-1">
				{#each data.ships as ship (ship.id)}
					{#if (quantities[ship.id] ?? 0) > 0}
						<li class="text-white text-sm">
							<span class="capitalize">{ship.name}</span>: {formatAmount(quantities[ship.id] ?? 0)}
						</li>
					{/if}
				{/each}
			</ul>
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
				disabled={!hasSelectedShips}
				onclick={() => (step = step === 'ships' ? 'mission' : 'review')}
				class="ml-auto px-4 py-1.5 text-white border-0 rounded text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed enabled:cursor-pointer {hasSelectedShips
					? 'bg-green-600 hover:enabled:bg-green-400 active:enabled:bg-green-600'
					: 'bg-red-800 hover:enabled:bg-red-400 active:enabled:bg-red-600'}"
			>
				Next
			</button>
		{:else}
			<button
				type="button"
				disabled={!hasSelectedShips}
				class="ml-auto px-4 py-1.5 text-white border-0 rounded text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed enabled:cursor-pointer {hasSelectedShips
					? 'bg-green-600 hover:enabled:bg-green-400 active:enabled:bg-green-600'
					: 'bg-red-800 hover:enabled:bg-red-400 active:enabled:bg-red-600'}"
			>
				Send fleet
			</button>
		{/if}
	</div>
</main>
