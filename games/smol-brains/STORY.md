# smol brains: the story (4.56, story lane)

Owner of this file: the story/onboarding lane (SMOL-BRAINS-RESUME-1130). It replaces the ark premise in DESIGN.md "The game it is becoming" for everything a player reads. Mechanics are unchanged.

## The premise, in one line
You are the last little flame of a shipwrecked ark's lamp. Wake the sleepers, make this island a home, and light a beacon so the other arks can find it.

## The premise, in full
The smols are a small, sleepy farming folk. They left their first home (a valley of orchards) when the grumps came, and sailed the wide sea in the ark *Lantern*, a big round-bellied wooden ship, asleep in seed-shaped pods below deck, looking for somewhere green. The ark's great lamp, at the top of its mast, kept the dark off.

Grumps live in the dark past the edge of every map, and hate a warm light. One night they came with a storm, put the lamp out, and drove the ark onto the rocks of this island. The pods float: they spilled into the surf and washed ashore. One little flame of the lamp held on. That is you.

A flame has no hands, but you can lend yourself to a smol and act with its hands; what you do together, it remembers, and passes on. The long sleep took what the smols knew (that's why their brains are smol). Every memory won back is an ember, and you burn brighter. The long goal: a lighthouse (the beacon) on the hill, bright enough for the other arks to see.

Why this premise: Ashton asked for a Stardew-style cozy rural feel and called the old story weird. The ark is in about 150 places across the game (wreck rooms, tablets, captains, the beacon ending), so it stays an ark, just a wooden one on the sea. Nothing about items, quests or saves changes.

## The first fifteen minutes (M1)
1. **Film, about 17 s.** Dusk at sea, the ark under sail with its lamp lit; a storm with grump eyes in the clouds; the lamp goes out; the ark strikes the rocks and the pods tumble into the surf; morning on the beach, and a little flame comes down to one pod. The plain line is the big caption from its first frame; the smols' words type in under it. (`intro.js`)
2. **You are Pip, on the beach, starving.** One goal on screen, one marker: eat the berries. (`firstnight.js`, list text in `possess.js` OPEN_QUEST)
3. **Wake the others.** Knock on the pod until two sleepers climb out.
4. **Gather two sticks** while the sun drops: grumps come out after dark.
5. **Light a fire at the nest.** Grumps hate a warm light.
6. **Make it to morning.** A grump comes out of the trees; lead it into the light.
7. **Dawn film**, the first ember, and you rise to the sky: the guide starts with who you are.

Rules carried from 4.23: play, don't watch (films under 20 s); one body first, then the sky; always one clear next thing; plain English first.

## Done on `sb-4.56-story`
- `intro.js`: new opening film, ending film (lighthouse and another ark at sea) and pod film (a pod washes up), all drawn in code; captions rewritten; calm music track (`lanternwakes`) in place of the battle track; the readable line shows at once.
- `embers.js`: all 16 lore pages retold for the sea (same ember counts).
- `lantern.js`: one line that put you "among the stars".
- `tests/story456.test.js` (new), `tests/story423.test.js` (accepts the new wording).

## Sent to the integrator as a patch (their files)
`/mnt/project-files/smol-brains/story/hook-wording-1.patch`: the first-day list tips (`possess.js`), the "you are Pip" card (`povhud.js`), the help page's story, the sky's first lesson and "crashed pod" → "washed-up pod" (`ui.js`).

## Still reads as space (other lanes' files, for the loop lane)
`dark.js`: "the ark's star chart", "a broken ark drone", "a piece of the ark comes down" (🛰 falls from the sky), "power cell", "a survivor from another ark" (👽). `sites.js`: second pods crash from the sky (the pod film now shows one washing up). `bosses.js`: "the one that caught the ark" is fine. `deep.js`: power cells, "old ark doors and lifts". Suggested: drones become "a ship's rat-trap gone wrong" or similar clockwork, power cells become "lamp oil", arkfall becomes "a piece of the ark washes in", pods arrive on the tide.

## Next for this lane
- Day 2 to day 7: one goal a day on the dawn card (`days.js`), each teaching one system by doing (plant, a home, a friend, a tool, a trip, a captain), with the director kept quiet until day 3 so the start isn't random.
- Quest board chapters (`quests.js`) retold in the same voice.
- The title screen backdrop and tagline in the cozy look (after the art lane's palette lands).
