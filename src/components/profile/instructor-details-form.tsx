"use client";

import { useActionState, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { choiceChipClassName, FormSection } from "@/components/ui/form-section";
import { Textarea } from "@/components/ui/textarea";
import { BIO_MAX_LENGTH } from "@/lib/profile/bio";
import { instructorStatusLabels } from "@/lib/labels";
import {
  updateInstructorDetailsAction,
  type ProfileActionState,
} from "@/lib/profile/actions";
import { cn } from "@/lib/utils";
import type {
  InstructorProfile,
  InstructorStatus,
  LessonType,
  Sport,
} from "@/types/database";

const initialState: ProfileActionState = { error: null, success: null };

const statusOptions = Object.entries(instructorStatusLabels) as [
  InstructorStatus,
  string,
][];

export function InstructorDetailsForm({
  details,
  lessonTypes,
  sports,
  selectedLessonTypeIds,
  selectedStatuses,
  selectedSportIds,
}: {
  details: InstructorProfile;
  lessonTypes: LessonType[];
  sports: Sport[];
  selectedLessonTypeIds: string[];
  selectedStatuses: InstructorStatus[];
  selectedSportIds: string[];
}) {
  const [state, formAction, isPending] = useActionState(
    updateInstructorDetailsAction,
    initialState,
  );
  const [statuses, setStatuses] = useState<InstructorStatus[]>(selectedStatuses);
  const [sportIds, setSportIds] = useState<string[]>(selectedSportIds);
  const [lessonTypeIds, setLessonTypeIds] = useState<string[]>(
    selectedLessonTypeIds,
  );
  const isZzp = statuses.includes("zzp");
  const visibleLessonTypes = lessonTypes.filter((lessonType) =>
    sportIds.includes(lessonType.sport_id),
  );

  const toggleStatus = (status: InstructorStatus) => {
    setStatuses((current) =>
      current.includes(status)
        ? current.filter((item) => item !== status)
        : [...current, status],
    );
  };

  const toggleSport = (sportId: string) => {
    if (sportIds.includes(sportId)) {
      const lessonIdsForSport = new Set(
        lessonTypes
          .filter((lessonType) => lessonType.sport_id === sportId)
          .map((lessonType) => lessonType.id),
      );
      setLessonTypeIds((selected) =>
        selected.filter((lessonTypeId) => !lessonIdsForSport.has(lessonTypeId)),
      );
      setSportIds((current) => current.filter((item) => item !== sportId));
      return;
    }

    setSportIds((current) => [...current, sportId]);
  };

  const toggleLessonType = (lessonTypeId: string) => {
    setLessonTypeIds((current) =>
      current.includes(lessonTypeId)
        ? current.filter((item) => item !== lessonTypeId)
        : [...current, lessonTypeId],
    );
  };

  return (
    <form action={formAction} className="space-y-5">
      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      {state.success ? (
        <Alert variant="info">
          <AlertDescription>{state.success}</AlertDescription>
        </Alert>
      ) : null}

      <FormSection title="Tarief en reisafstand">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="hourlyRateEuro">Uurtarief (€)</Label>
            <Input
              defaultValue={
                details.hourly_rate_cents != null
                  ? details.hourly_rate_cents / 100
                  : undefined
              }
              id="hourlyRateEuro"
              min={1}
              name="hourlyRateEuro"
              required
              step="0.50"
              type="number"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="travelDistanceKm">Reisafstand (km)</Label>
            <Input
              defaultValue={details.travel_distance_km}
              id="travelDistanceKm"
              max={250}
              min={1}
              name="travelDistanceKm"
              required
              type="number"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="yearsExperience">Jaren ervaring</Label>
            <Input
              defaultValue={details.years_experience}
              id="yearsExperience"
              max={60}
              min={0}
              name="yearsExperience"
              required
              type="number"
            />
          </div>
        </div>
      </FormSection>

      <FormSection title="Jouw situatie">
        <div className="space-y-1.5">
          <Label className="sr-only">Jouw situatie</Label>
          <div className="flex flex-wrap gap-2">
            {statusOptions.map(([status, label]) => (
              <label
                className={cn(
                  choiceChipClassName,
                  statuses.includes(status) &&
                    "border-primary/40 bg-primary-soft font-medium text-primary-soft-foreground",
                )}
                key={status}
              >
                <input
                  checked={statuses.includes(status)}
                  className="sr-only"
                  name="statuses"
                  onChange={() => toggleStatus(status)}
                  type="checkbox"
                  value={status}
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        {isZzp ? (
          <div className="grid gap-3 rounded-lg border border-border bg-subtle p-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="kvkNumber">KvK-nummer</Label>
              <Input
                defaultValue={details.kvk_number}
                id="kvkNumber"
                name="kvkNumber"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="btwNumber">Btw-nummer (optioneel)</Label>
              <Input
                defaultValue={details.btw_number}
                id="btwNumber"
                name="btwNumber"
              />
            </div>
          </div>
        ) : null}
      </FormSection>

      <FormSection title="Sporten en lesvormen">
        <div className="space-y-1.5">
          <Label>Specialisaties</Label>
          <div className="flex flex-wrap gap-2">
            {sports.map((sport) => (
              <label
                className={choiceChipClassName}
                key={sport.id}
              >
                <input
                  checked={sportIds.includes(sport.id)}
                  className="sr-only"
                  name="sportIds"
                  onChange={() => toggleSport(sport.id)}
                  type="checkbox"
                  value={sport.id}
                />
                {sport.name}
              </label>
            ))}
          </div>
        </div>

        {visibleLessonTypes.length > 0 ? (
          <div className="space-y-1.5">
            <Label>Lesvormen (optioneel)</Label>
            <div className="flex flex-wrap gap-2">
              {visibleLessonTypes.map((lessonType) => (
                <label
                  className={choiceChipClassName}
                  key={lessonType.id}
                >
                  <input
                    checked={lessonTypeIds.includes(lessonType.id)}
                    className="sr-only"
                    name="lessonTypeIds"
                    onChange={() => toggleLessonType(lessonType.id)}
                    type="checkbox"
                    value={lessonType.id}
                  />
                  {lessonType.name}
                </label>
              ))}
            </div>
          </div>
        ) : null}
      </FormSection>

      <FormSection title="Over jou">
        <div className="space-y-1.5">
          <Label htmlFor="bio">Korte bio (optioneel)</Label>
          <Textarea
            defaultValue={details.bio}
            id="bio"
            maxLength={BIO_MAX_LENGTH}
            name="bio"
            placeholder="Wie ben je en wat maakt jouw lessen bijzonder?"
            rows={2}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="workExperience">Werkervaring</Label>
          <Textarea
            defaultValue={details.work_experience}
            id="workExperience"
            name="workExperience"
            rows={4}
          />
        </div>
      </FormSection>

      <Button disabled={isPending} type="submit">
        {isPending ? "Instructeursprofiel opslaan…" : "Instructeursprofiel opslaan"}
      </Button>
    </form>
  );
}
