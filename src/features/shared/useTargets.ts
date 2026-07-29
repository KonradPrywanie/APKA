import { useLiveQuery } from 'dexie-react-hooks'
import type { NutritionTargets, Profile, WeightTrendPoint } from '@/domain/types'
import {
  adaptiveTdee,
  currentTrendKg,
  nutritionTargets,
  trendRateKgPerWeek,
  weightTrend,
  type AdaptiveTdeeResult,
} from '@/domain/calc'
import { mealLogRepo, weightRepo } from '@/db/repositories'

export interface TargetsState {
  targets: NutritionTargets
  /** Realny wydatek z danych. Null, dopóki nie ma 14 dni z pokryciem ≥70%. */
  adaptive: AdaptiveTdeeResult | null
  trend: WeightTrendPoint[]
  /** Masa z TRENDU, nie z ostatniego pomiaru — patrz `weightTrend`. */
  currentWeightKg: number
  rateKgPerWeek: number | null
  measurementCount: number
}

/**
 * Cele żywieniowe policzone z bieżących danych.
 *
 * Kolejność jest istotna: najpierw trend masy, potem BMR/TDEE z mnożnika
 * (potrzebny jako punkt odniesienia dla sanity-checku), a na końcu — jeśli
 * danych wystarcza — podmiana TDEE na policzony z rzeczywistości.
 */
export function useTargets(profile: Profile): TargetsState | undefined {
  return useLiveQuery(async () => {
    const [entries, intake] = await Promise.all([
      weightRepo.all(),
      mealLogRepo.dailyIntake(),
    ])

    const trend = weightTrend(entries)
    const currentWeightKg = currentTrendKg(trend) ?? profile.startWeightKg
    const baseline = nutritionTargets(profile, currentWeightKg)
    const adaptive = adaptiveTdee({ trend, intake, bmr: baseline.bmr })

    return {
      targets: adaptive ? nutritionTargets(profile, currentWeightKg, adaptive.tdee) : baseline,
      adaptive,
      trend,
      currentWeightKg,
      rateKgPerWeek: trendRateKgPerWeek(trend),
      measurementCount: entries.length,
    }
  }, [profile.id, profile.updatedAt])
}
