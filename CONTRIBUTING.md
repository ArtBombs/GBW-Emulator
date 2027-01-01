# Contributing

[Português](CONTRIBUTING.pt-BR.md)

GBW Emulator is an open fan project, and you can help without programming. Today, the most useful contribution is a good test on a
watch that is not the Amazfit Balance.

## Test on your watch

**The quick way:** install [RetroBench](https://github.com/ArtBombs/GBW-Emulator/releases/tag/retrobench-v1.0.3). It tests the watch by itself in about 3 minutes and opens an issue with the report
already filled in.

**With your own games:**

1. [Install the app](README.md#install) and turn on **Developer mode** on its phone page.
2. Play the same game for at least a minute. Adjustris and Dunas come with the app, so everyone can compare them.
3. Tap **EXIT** and wait on the watch menu, with the Zepp app open.
4. On the phone page, under **Measurements**, copy what is in **Full text, to copy**.
5. [Open an issue](https://github.com/ArtBombs/GBW-Emulator/issues/new) with that text, your watch model and what you noticed in the
   picture and the controls. A test where everything went well is useful too.

## Report a problem

Search the [issues](https://github.com/ArtBombs/GBW-Emulator/issues?q=is%3Aissue) first. If yours is not there, open one and tell us:

- the watch model, its Zepp OS version and the app version, shown at the top of the watch menu;
- the game, its region and its size;
- what you did, step by step, what you expected and what happened;
- whether it happens every time;
- the measurement text, if the game got to run.

A photo or a video helps a lot. Do not attach the game file. Without the watch model and the steps, nobody can reproduce the problem,
and the issue may be closed.

## Where help is most useful

- **Other watches.** Only the Balance has been tested. Speed and free memory on the other models and chips are unknown.
- **Faster games.** The `tools/atalhos*.mjs` files rewrite the heavy routines of known games as a single function. They hold no byte
  of any game, and each routine is checked against the original instructions.
- **Screen.** On the Balance, any change to the picture costs the system about 15 ms, whatever its size. Changing the screen fewer
  times makes every game faster.
- **Line-by-line effects.** Today they show up without the effect.
- **Languages.** The texts are in pairs, easy to extend: see [Translate](README.md#translate).

The long-term goals are in the [Roadmap](README.md#roadmap).

## Change the code

1. For a large change, open an issue first, so we can agree on the path before you spend your time.
2. Read [How it works](README.md#how-it-works) and [Before you change the code](README.md#before-you-change-the-code). Zepp OS has traps
   that only show up on the watch.
3. Fork the project, create a branch and keep each pull request to one subject.
4. Run the tests. They simulate the watch and the phone and take a few minutes. A line that starts with `FALHA` is a failure.

   ```
   npm install
   npm test
   ```

5. In the pull request, say what changed and how you tested it: on which watch, or only in simulation. If it is about speed, include
   the measurements from before and after.

Comments and names in the code are in Portuguese. Yours can be in English.

## Rules

- **No commercial games**, in the code, in the issues or as download links.
- No names, logos or artwork from Nintendo or other companies inside the app.
- What you send is published under the project's [MIT license](LICENSE), and you stay as the author in the commit history.
- Victor, [@ArtBombs](https://github.com/ArtBombs), reviews everything and decides what goes in. This is a hobby project: an answer may
  take a few days.
