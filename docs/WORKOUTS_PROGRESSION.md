# Sessions and progression

[Documentation home](INDEX.md) · [README](../README.md)

- [Scheduling and skipped sessions](#scheduling-and-skipped-sessions)
- [Log and resume a session](#log-and-resume-a-session)
- [Proposed session warm-up](#proposed-session-warm-up)
- [Finish, abandon, or reset](#finish-abandon-or-reset)
- [Exercise help](#exercise-help)
- [Compare performance](#compare-performance)
- [Adjust the next set](#adjust-the-next-set)
- [Progression calculation](#progression-calculation)
- [Starting and adjusting loads](#starting-and-adjusting-loads)
- [Programming guidelines](#programming-guidelines)
- [Equipment and variation selection](#equipment-and-variation-selection)
- [History and retained progress](#history-and-retained-progress)
- [Repeated requests and network interruptions](#repeated-requests-and-network-interruptions)
- [Statistics](#statistics)

## Scheduling and skipped sessions

A session can start on a different day from the planned date. It then appears on its actual start
day; its original planned date remains stored, without recreating a session on that date or moving
other sessions. Resuming a session in progress preserves its start day.

A session marked “Skipped” can be returned to planned status from the calendar, then started or
moved; it retains its date and data.

## Log and resume a session

During a session, enter the load and repetitions for the proposed sets, then confirm them. A set
confirmed by mistake can be undone. Leaving a session without finishing keeps it in progress and
preserves confirmed sets. Unconfirmed input may be lost on reload. The Session tab lets you resume;
another session cannot start while the first remains in progress.

Between sets, the rest timer can be shortened, extended or skipped. Completion shows a green animated cue that stays visible until dismissed or the next set starts; reduced-motion preferences disable the pulse. The final working set of each exercise starts no rest.

The timer measures time since the start, including while the app is closed, and progression waits
until the session ends. The Warm-up button displays instructions without adding a set to the program.

## Proposed session warm-up

Put a **Warm-up · 3 min** panel above the first exercise. Open it when a new workout
starts and offer **Start** and **Skip**. During the warm-up, show the current movement, a
countdown, and the next movement. Offer **Pause** and **Resume**. On completion or skip, collapse
the panel and open the first exercise. On return to an in-progress workout, restore the current
warm-up step or leave the active exercise open if the warm-up was already completed or skipped.

Use the planned movement patterns and primary muscles to choose a short circuit at an easy,
gradually increasing pace. Prioritize a rehearsal of the first strength exercise and group similar
movements so the circuit stays between two and five minutes. Use movements without equipment, such
as marching in place, side steps, shoulder rotations, hip hinges and bodyweight squats.
An optional easy cardio interval can extend the usual three-minute circuit to a maximum of five
minutes. [NHS warm-up examples](https://www.nhs.uk/live-well/exercise/how-to-warm-up-before-exercising/)

For a lower-body workout that begins with squats, a three-minute circuit can use four 45-second
intervals. Start with marching in place, move to hip hinges, add alternating short reverse lunges,
and finish with bodyweight squats. For an upper-body workout, use arm swings during the march,
shoulder rotations, shoulder-blade movements, and an unloaded rehearsal of the opening exercise.

The warm-up counts toward elapsed session time. Working sets drive the progress bar, records and
training progression. Exercise-specific warm-up guidance remains available for preparing heavier
loads.

## Finish, abandon, or reset

The Finish button offers **Continue session**, **Quit without saving**, and **Finish and save**.
Quitting without saving deletes sets from this attempt and returns the same session to planned
status on its original planned date. Finishing saves confirmed sets and updates progression.

From a completed session's history details, **Reset session** deletes its results and returns it
to planned status; records and retained progress are recalculated from remaining sessions.
Confirmation and a backup precede the reset. Old set-entry requests are rejected to prevent sets
from reappearing after a reset.

## Exercise help

Exercise help during a session separates numbered instructions, the load to enter, advice for
finding a starting load, and the RM table when available. Advice encourages starting light,
keeping 2–3 repetitions in reserve, and adjusting in small increments; without equipment, start
without added weight and choose an easier variation if needed.

## Compare performance

The set column, personal record notification and previous-workout table display the estimated
one-repetition maximum (1RM) in kilograms. Epley is the default formula. The selected formula in
advanced settings also applies to the display. For one repetition, the estimate is the recorded
weight. The column shows a dash for sets without external load and exercises with resistance bands.

## Adjust the next set

When a confirmed working set falls below its target, a suggestion can appear above the next
working set of the same exercise. **Apply** fills its editable load and rep fields. **Keep target**
closes the suggestion and preserves your input. Confirm the set after performing it.

The comparison uses the selected 1RM formula and the lower end of the repetition range. An applied
suggestion becomes the target used to evaluate that set. To leave a two-rep margin, the app checks
which available loads would reach the minimum reps plus two within the achieved 1RM. It selects the
highest qualifying load up to the load just used and below the target load. For bodyweight, bands,
or sets outside the 1RM comparison range, it compares repetitions directly. If no suitable load can
be calculated after a miss, it suggests one fewer rep than performed, bounded at one and capped at
the repetition goal. Correcting or undoing the previous set updates or removes the suggestion.

For example, the goal is 20 kg × 8–12 and the result is 20 kg × 6, for an Epley estimate of
24 kg versus a 25.33 kg goal. The load corresponding to 10 reps at that estimate is 18 kg.
If available, the next-set suggestion is 18 kg × 8. A suggestion applies to one next set in the
open workout. Like other unconfirmed inputs, an applied suggestion may be lost on reload.
Confirmed results remain the input to progression between workouts. The two-rep margin is a
design choice informed by the use of repetitions in reserve to manage effort.
[ACSM position stand](https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/)

## Progression calculation

Progression uses actual recorded performance. It adjusts load and repetition targets while
maintaining continuity between exercises; reviews may suggest a lighter week. Finishing a session and saving progress form a single transaction: if
calculation fails, the session remains in progress and can be finished again.

The next load/repetition target is calculated when a session is finished, using confirmed
working sets only. Progress belongs to the exercise, across all programs. Starting the next
session synchronizes its targets with that shared progress, including sessions planned before
the previous workout. A different repetition range converts the learned load with the Epley
estimate and rounds down to available equipment. Planned sessions keep their exercise selection
and set counts; this synchronization updates load and repetition targets.

## Starting and adjusting loads

For beginners, the engine limits each exercise to three sets and uses double progression,
including for strength goals, with an initial range of 8–12 repetitions. Dumbbell weights are
expressed per dumbbell. Instructions repeat this on the details page and in session help
(2 dumbbells of 10 kg → enter 10 kg). Starting-load calculation distinguishes a two-dumbbell
movement from a one-arm movement.

For an unfamiliar exercise, completed working sets from a similar exercise take precedence over
the generic profile estimate. A compatible variation must share its main muscle, movement pattern,
mechanic, force, unilateral convention and free-weight family (barbell, EZ bar, dumbbell or
kettlebell). The most recent compatible performance is converted to the new repetition target,
reduced by 20% for the unfamiliar variation and rounded down to an available load. This remains
a first-attempt estimate, explained in the session, and does not create learned progress until
the new exercise is performed. Warm-ups, unfinished sessions and deloads are excluded. Different
weight families, machines, bands and bodyweight movements retain the generic starting estimate.

Automatic increases remain limited to 10% of the load or 1 kg for small loads; if equipment
requires a larger jump, the load stays unchanged. A set taken to failure (RPE ≥ 9.5 or RIR = 0)
blocks another immediate increase. Targets adapt to current equipment without erasing past performance.

## Programming guidelines

These rules are programming choices informed by [ACSM
2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/) recommendations: progressive training of
major muscle groups, appropriate volume, and no requirement to train to failure. They do not
provide individual validation of starting loads.

## Equipment and variation selection

During creation, the engine favors exercises using available equipment and distributes variations
across sessions, such as flat presses in A and incline presses in B with an adjustable bench.
Selection includes dumbbell squats and deadlifts, floor presses, and kettlebell rows.

Equipment requirements remain specific to each catalog movement: a dumbbell does not automatically
replace a kettlebell. Body-weight exercises remain possible when appropriate or when equipment is
unavailable. Time estimation counts both sides of unilateral exercises.

A load manually added to a body-weight exercise is saved; the engine does not yet automatically
suggest optional added weight.

## History and retained progress

Exercise progress is retained independently of the program: deleting a program and creating
another allows progression to resume for previously practiced movements. Editing, undoing, or
deleting a historical set, removing its exercise, or deleting its session recalculates retained
progress from remaining history and invalidates the relevant weekly review. Weeks follow the
local calendar.

A deleted session's slot remains marked as deleted to prevent automatic scheduling from recreating
it, including an old test session completed on a future date. For older sessions without saved
calculation context, recovery conservatively uses their actual performance.

## Repeated requests and network interruptions

An already saved set can be submitted again identically without duplication; resubmission with
different values is rejected to avoid silent overwrites. Finishing a session waits for pending
saves. If the network response to finishing or cancellation is lost, the interface checks the
actual saved state before continuing.

## Statistics

The home screen provides access to history. Statistics show volume, progression, records, and
body-weight tracking.
