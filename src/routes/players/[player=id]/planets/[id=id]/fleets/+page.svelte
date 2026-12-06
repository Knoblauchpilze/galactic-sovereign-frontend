<script lang="ts">
	import { DtosFleetMissionDto } from '#lib/api/galactic-sovereign/client';
	import { formatAmount } from '#lib/format';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let quantities: Record<string, number | undefined> = $state({});
	const hasSelectedShips = $derived(
		data.ships.some((ship) => ship.available > 0 && (quantities[ship.id] ?? 0) > 0)
	);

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
	<div class="flex flex-wrap items-center justify-between gap-4">
		<label class="flex items-center gap-3 text-gray-400 text-sm font-medium">
			Fleet mission
			<select
				name="mission"
				class="px-3 py-2 bg-[#333] text-white border border-[#444] rounded text-sm cursor-pointer"
			>
				<option value={DtosFleetMissionDto.MissionColonize}>Colonize</option>
				<option value={DtosFleetMissionDto.MissionTransport}>Transport</option>
			</select>
		</label>
		<button
			type="button"
			disabled={!hasSelectedShips}
			class="px-4 py-1.5 text-white border-0 rounded text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed enabled:cursor-pointer {hasSelectedShips
				? 'bg-green-600 hover:enabled:bg-green-400 active:enabled:bg-green-600'
				: 'bg-red-800 hover:enabled:bg-red-400 active:enabled:bg-red-600'}"
		>
			Send fleet
		</button>
	</div>
</main>
