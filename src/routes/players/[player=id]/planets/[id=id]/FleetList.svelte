<script lang="ts">
	import { refreshAll } from '$app/navigation';
	import { ModelsFleetStatus } from '#lib/api/galactic-sovereign/client';
	import { formatAmount, formatDuration } from '#lib/format';
	import type { PageData } from './$types';

	let { fleets, compact = false }: { fleets: PageData['fleets']; compact?: boolean } = $props();
	let remainingSeconds: Record<string, number> = $state({});
	const refreshedEvents: Record<string, boolean> = {};

	$effect(() => {
		const currentFleets = fleets;
		if (currentFleets.length === 0) {
			remainingSeconds = {};
			return;
		}

		const updateTimers = () => {
			const now = Date.now();
			let refreshForFleet = false;
			const remaining: Record<string, number> = {};
			for (const fleet of currentFleets) {
				remaining[fleet.id] = Math.max(0, (new Date(fleet.nextEventAt).getTime() - now) / 1000);
				const eventKey = `${fleet.id}:${fleet.status}:${fleet.nextEventAt}`;
				if (remaining[fleet.id] === 0 && !refreshedEvents[eventKey]) {
					refreshedEvents[eventKey] = true;
					refreshForFleet = true;
				}
			}
			remainingSeconds = remaining;
			if (refreshForFleet) void refreshAll();
		};

		updateTimers();
		const interval = window.setInterval(updateTimers, 1000);
		return () => window.clearInterval(interval);
	});
</script>

<header class="px-5 py-3 {compact ? '' : 'border-t border-[#444]'}">
	<h2 class="text-sky-400 text-base font-medium">Fleets</h2>
</header>

{#each fleets as fleet (fleet.id)}
	<div
		class="group relative flex items-center justify-between min-h-16 px-5 py-3 border-t border-[#444]"
	>
		<div
			class={compact
				? 'flex min-w-0 w-full items-baseline gap-4 overflow-x-auto whitespace-nowrap'
				: 'flex flex-col gap-1'}
		>
			<div class="flex items-baseline gap-2" class:shrink-0={compact}>
				<span class="text-white text-sm font-medium capitalize">
					{fleet.mission.toLowerCase()}
				</span>
				<span
					class="text-green-500 text-xs uppercase tracking-wider"
					class:font-bold={fleet.status === ModelsFleetStatus.StatusOutbound}
				>
					{fleet.status}
				</span>
				{#if fleet.foreign}
					<span class="text-amber-400 text-xs uppercase tracking-wider"> (EXTERNAL) </span>
				{/if}
			</div>
			<div
				class="{compact
					? 'flex shrink-0 items-baseline gap-4'
					: 'flex flex-col gap-0.5'} text-xs text-gray-400"
			>
				<span>Destination: {fleet.destination}</span>
				<span>
					{fleet.eventLabel} in: {formatDuration(
						remainingSeconds[fleet.id] ?? fleet.remainingSeconds
					)}
				</span>
				{#if compact}
					<span>Ships: {formatAmount(fleet.shipCount)}</span>
					{#if fleet.cargo.length > 0}
						<span>
							Cargo:
							{#each fleet.cargo as resource, index (resource.id)}
								{#if index > 0},
								{/if}<span class="capitalize">{resource.name}</span>: {formatAmount(
									resource.amount
								)}
							{/each}
						</span>
					{/if}
				{/if}
			</div>
		</div>
		{#if !compact}
			<div
				class="pointer-events-none absolute top-full left-5 z-10 mt-2 hidden group-hover:flex gap-6 whitespace-nowrap rounded border border-[#444] bg-[#333] px-3 py-2 text-sm text-white shadow-lg"
			>
				<span><span class="text-gray-400">Ships:</span> {formatAmount(fleet.shipCount)}</span>
				<div class="flex flex-col">
					<span class="text-gray-400">Cargo:</span>
					{#each fleet.cargo as resource (resource.id)}
						<span>
							<span class="capitalize">{resource.name}</span>: {formatAmount(resource.amount)}
						</span>
					{:else}
						<span>No cargo</span>
					{/each}
				</div>
			</div>
		{/if}
	</div>
{:else}
	<div class="flex items-center min-h-16 px-5 py-3 border-t border-[#444]">
		<span class="text-gray-400 text-sm">No fleets at the moment</span>
	</div>
{/each}
