# Changelog

Wszystkie istotne zmiany w projekcie Onda są dokumentowane w tym pliku.

Wersję ustala **release-please** na podstawie commitów Conventional Commits
(`feat` → minor, `fix` → patch, `BREAKING CHANGE` → major). `package.json` trzyma
na `main` wersję ostatnio opublikowanego release'a; wersję podnosi wyłącznie commit
`chore(main): release X.Y.Z` z PR-a release-please. Ręczne `npm version` na `main`
jest błędem — pilnują tego `npm run version:check` i `npm run check:artifacts` w CI.

## [1.7.0](https://github.com/gb-redRabit/Onda/compare/v1.6.0...v1.7.0) (2026-12-30)


### Features

* add quarantine, keep rules, filters and automation ([23bd6ba](https://github.com/gb-redRabit/Onda/commit/23bd6ba6bdee9c4d0e4ca055c85c381523e015c3))
* **curator:** add escape exit and defer action ([3e2531d](https://github.com/gb-redRabit/Onda/commit/3e2531d093aea0b32ee4d6a75b9e0fc69ee0b0be))
* **curator:** add folder tree and music playback ([7d3ebdd](https://github.com/gb-redRabit/Onda/commit/7d3ebddb189e501e26acfa06d2b4b45675fa892b))
* **curator:** add swipe-based library review page ([d6743b8](https://github.com/gb-redRabit/Onda/commit/d6743b8e29f874afe5a0707d96d0c4c552aac156))
* **diagnostics:** expose library scan and cover cache metrics ([9383a61](https://github.com/gb-redRabit/Onda/commit/9383a61703736356221565326d600cccb19452aa))
* finish automation scheduler, duplicate undo and media selection ([46dc43a](https://github.com/gb-redRabit/Onda/commit/46dc43a061cecfecf0bb33c9810a624d64c6bcbe))
* finish optional polish for filters, keeps, quarantine and duplicates ([016793d](https://github.com/gb-redRabit/Onda/commit/016793d9dbe27d67cee0d011c872a26a01042416))
* **library:** create playlists from whole albums ([54b734c](https://github.com/gb-redRabit/Onda/commit/54b734c9b3dd8f7aa9d702aa7ef8435e020c9c84))
* **security:** pin yt-dlp DNS through a local proxy ([8cc48a7](https://github.com/gb-redRabit/Onda/commit/8cc48a75757b817b43c1217386a3b2dfa6a9a6f8))
* **updater:** require explicit install for unsigned builds ([0d47da6](https://github.com/gb-redRabit/Onda/commit/0d47da6ed684b13ca0d1db5409a12c403ba739d8))


### Bug Fixes

* **ci:** accept DMG license prompt in installer smoke ([ff5a237](https://github.com/gb-redRabit/Onda/commit/ff5a237f1f7cc3f3f59617977130d5229bb9aa87))
* **ci:** verify DMG app signature and architecture ([3f5cb32](https://github.com/gb-redRabit/Onda/commit/3f5cb32869d0ef6797535e094a56ef63380370c1))
* **curator:** hide scrollbars while dragging cards ([65db7cd](https://github.com/gb-redRabit/Onda/commit/65db7cd2d3d76970a9b278631ac972ceb4a5cc93))
* **explorer:** update file lists in place after mutations ([080f9b4](https://github.com/gb-redRabit/Onda/commit/080f9b46dd82a0a875aff271c579e741ceb2a215))
* finish quarantine, scheduler and explorer hardening ([28ec808](https://github.com/gb-redRabit/Onda/commit/28ec808b2bdc84f380655621e047c58eb84c1e2a))
* harden automation settings and IPC input limits ([36aad74](https://github.com/gb-redRabit/Onda/commit/36aad74b8e856827440f3549ffdc563ea20e10dd))
* harden quarantine and automation path handling ([b9ef13f](https://github.com/gb-redRabit/Onda/commit/b9ef13fb7db7bf97548da85fd4aa93362321d1ca))
* **library:** sequence journal patches to ignore stale entries ([bdc8fb3](https://github.com/gb-redRabit/Onda/commit/bdc8fb37c46e4cecc2d317e42d5ce8e99fd7b0a7))
* **library:** sync renames and curator deletions to explorer windows ([8fc4f69](https://github.com/gb-redRabit/Onda/commit/8fc4f69e28b5223c2817bf9c9029c5a9a0891c3e))
* **player:** drop queued duplicates when playing now ([d4cf26f](https://github.com/gb-redRabit/Onda/commit/d4cf26fb36b69f5de4b3383eef6bf3a2c69520ad))
* **player:** prevent queue replay and reload video subtitles ([0d020bc](https://github.com/gb-redRabit/Onda/commit/0d020bc7a3a43b22cf45d5a5d3c5f070e1ab4410))
* **security:** allowlist provider login popups ([651608d](https://github.com/gb-redRabit/Onda/commit/651608da88f6bab149ac2141526ebcc092f42dd1))
* **security:** drop meta-only frame-ancestors directive ([f7384e1](https://github.com/gb-redRabit/Onda/commit/f7384e170aea685f46598507283c315dffbe3d4b))
* **security:** harden fatal errors, external links and fs metadata ([0136d85](https://github.com/gb-redRabit/Onda/commit/0136d85a01fcfb8b60be869c49f9e82523de03ef))
* **security:** narrow frame-src to YouTube embeds ([f15ce73](https://github.com/gb-redRabit/Onda/commit/f15ce7336008e011d1fd52ac40011e27bee4b612))
* **security:** restrict subtitle I/O to allowed media roots ([6f2fbc3](https://github.com/gb-redRabit/Onda/commit/6f2fbc3cef413219fc6ef6ed7f42352f0e6dd21d))
* stop waveform precompute on shutdown ([925b3d0](https://github.com/gb-redRabit/Onda/commit/925b3d0d758cba8f16fbd67af7fa60ec37eb10ce))
* **themes:** enforce WCAG AA contrast across all builtin themes ([f453a09](https://github.com/gb-redRabit/Onda/commit/f453a09b86cb2c1a9a2d81e4dc1bea93f35f0779))


### Performance Improvements

* **build:** stop preloading route-only lucide icons ([3b5e6bc](https://github.com/gb-redRabit/Onda/commit/3b5e6bcb0a4fac56efcfa930a1af619f6139636b))
* **cover:** track cache bytes incrementally and use LRU order ([bb254d4](https://github.com/gb-redRabit/Onda/commit/bb254d4d8d1971d4a3f4bc15753b648971c33221))
* **curator:** analyze images in one pass with progress and cancel ([5d69d10](https://github.com/gb-redRabit/Onda/commit/5d69d10db66aa6908de0dd434474e6f866173ebd))
* **library:** apply watcher changes incrementally ([1bc2640](https://github.com/gb-redRabit/Onda/commit/1bc26408d51f7060f10ce624ad1bcc1f874ecd83))
* **library:** journal watcher patches instead of rewriting snapshot ([2ff5294](https://github.com/gb-redRabit/Onda/commit/2ff529481603a7fce3376f8726749d7cd1d13c0a))
* **library:** persist playlists per file and save only changes ([4dc0eda](https://github.com/gb-redRabit/Onda/commit/4dc0eda024e9f44a8d13dcfbe6d8c753afe05aa6))
* **library:** store playlists in a dedicated JSON file ([90f8219](https://github.com/gb-redRabit/Onda/commit/90f82195912cefe5fdf99b80ac0aa8539747057e))
* **library:** update stats incrementally on scan patches ([1a86aa5](https://github.com/gb-redRabit/Onda/commit/1a86aa5c8c91b7f3bd4ff86d2d95783c9bc1b4b5))
* precompute waveforms after library scan ([b9d00b9](https://github.com/gb-redRabit/Onda/commit/b9d00b931e7ee795c5af6c27fcbc0245292cc755))
* share cover observers, lazy-load JASSUB and trim scan work ([9d412b9](https://github.com/gb-redRabit/Onda/commit/9d412b9afc021b4b6d8eac1af8c011fa982537d4))
* **startup:** defer non-critical renderer IPC work to idle time ([3f28888](https://github.com/gb-redRabit/Onda/commit/3f28888e14102f4dc0f7c87e0186567c81c45fac))

## [1.6.0](https://github.com/gb-redRabit/Onda/compare/v1.5.0...v1.6.0) (2026-12-08)


### Features

* **library:** open playlists in tabs ([e440f1a](https://github.com/gb-redRabit/Onda/commit/e440f1af2ee2a482e883a2bb5e3429814ad66c39))
* **library:** open playlists in tabs ([37823b4](https://github.com/gb-redRabit/Onda/commit/37823b4663a8083776cdc686a21dc2a1bd8b0c80))
* **online:** split subscription downloads into missing and new ([bb6a4fb](https://github.com/gb-redRabit/Onda/commit/bb6a4fb293657c1c2d5ef399b071bf4d7a781155))
* **plugins:** add app:stop cleanup hook before termination ([b97e71f](https://github.com/gb-redRabit/Onda/commit/b97e71f639c11c7f0f54d9a00fdc3a6ce94ca702))
* **plugins:** run app:stop on graceful quit ([fb2bdf8](https://github.com/gb-redRabit/Onda/commit/fb2bdf86ca9cf199fb63c8c25fdd194c3e8c510e))
* **plugins:** run app:stop on graceful quit ([f296634](https://github.com/gb-redRabit/Onda/commit/f296634d576a42bfe857fb1b4db18b2b6cfd68c3))
* **security:** deny main-window-only IPC in auxiliary windows ([76adce8](https://github.com/gb-redRabit/Onda/commit/76adce85f4f4a37e6c42239cbf3d1ebefc78a493))
* **tools:** remember video clipper export settings ([c101692](https://github.com/gb-redRabit/Onda/commit/c101692f4a2f95b6bd08b7047f6101645f6ffd7f))
* **tools:** remember video clipper export settings ([291798d](https://github.com/gb-redRabit/Onda/commit/291798d6f90f7316d838c2033858c87e0807bdbe))


### Bug Fixes

* bound thumbnail batches, rate-limit settings and measure list rows ([f54d6e0](https://github.com/gb-redRabit/Onda/commit/f54d6e028b55c52d852434af7b5cd2eee095d687))
* **discord:** enforce local cover upload opt-in in main ([7ebcd82](https://github.com/gb-redRabit/Onda/commit/7ebcd82efbebda9f6d4c19eec8837c0ccba11c58))
* **ffmpeg:** use native ARM64 binaries on Apple Silicon ([c98e437](https://github.com/gb-redRabit/Onda/commit/c98e437db738c07e3fabd89fa89a7b464e6b11f2))
* **fs:** allow the system temp directory as a scratch destination ([c71a8db](https://github.com/gb-redRabit/Onda/commit/c71a8dbcf1ca61847e753aab8cdb070975eae59e))
* harden store migration and library persistence ([6718963](https://github.com/gb-redRabit/Onda/commit/67189630a340d8086890770a02db29ee038d7a65))
* kill spawned media processes on shutdown ([ba35d2c](https://github.com/gb-redRabit/Onda/commit/ba35d2c935afa50cea5c2654dcb32d3581a21094))
* **library:** hide playlist tab strip when no valid tabs remain ([0c6c5ce](https://github.com/gb-redRabit/Onda/commit/0c6c5cedec3e8453e2c63fba0d541ae152306d54))
* **main:** lock window security flags and clear transcode in-flight on rejection ([e4fe727](https://github.com/gb-redRabit/Onda/commit/e4fe72728332a8908f1412d4c2249f56aceb01a5))
* **plugins:** repair bundled examples and add app:stop cleanup hook ([9a30877](https://github.com/gb-redRabit/Onda/commit/9a30877848fb528d34668a07c0e834657908bd6c))
* **plugins:** repair bundled examples and report async failures ([610a2ca](https://github.com/gb-redRabit/Onda/commit/610a2cada1c1692fc506223e225e05d41cfa31cc))
* **plugins:** restore faded volume after app restart ([9560e78](https://github.com/gb-redRabit/Onda/commit/9560e7849396e4523415c68a61eb517d7502e439))
* remove temporary yt-dlp cookie files on quit ([d22ab34](https://github.com/gb-redRabit/Onda/commit/d22ab34c86dd1f020cb3683a9023821bb84fe9bf))
* **security:** block IPv4-compatible IPv6 SSRF and validate provider ids ([d44ad59](https://github.com/gb-redRabit/Onda/commit/d44ad59cc009d76e75b125582c4c7763103385f9))
* **security:** close renderer-to-main file and credential escalations ([67253b1](https://github.com/gb-redRabit/Onda/commit/67253b1f2a8ebe015566931b71b12a0562f914dd))
* **security:** confirm opening unknown file types ([08f6a42](https://github.com/gb-redRabit/Onda/commit/08f6a422637200993a4671ac29e80948637eacad))
* **security:** encrypt stored YouTube cookies at rest ([6c0c61a](https://github.com/gb-redRabit/Onda/commit/6c0c61a906081beb404479dce906d65f0c15c34d))
* **security:** fail closed on proxy passwords and plugin symlinks ([23c23ee](https://github.com/gb-redRabit/Onda/commit/23c23eed9acbc3217e53312523e2fe6d554b1bfd))

## [1.5.0](https://github.com/gb-redRabit/Onda/compare/v1.4.0...v1.5.0) (2026-12-02)


### Features

* **auth:** warn about passkeys in the embedded Google login ([6adcd83](https://github.com/gb-redRabit/Onda/commit/6adcd836c0084ddd81b3eb22b1b6d39f02a80fe4))
* **library:** prune entries when media files go missing ([159edb6](https://github.com/gb-redRabit/Onda/commit/159edb63cc646af0fa7db4b4af6e697445c7a922))


### Bug Fixes

* **covers:** cache artwork per display size and pin visible tiles ([24a0d78](https://github.com/gb-redRabit/Onda/commit/24a0d7878cb107a50ceda0635fb781e212af211c))
* **covers:** crop square artwork and size thumbnails by DPI ([c3b3cfe](https://github.com/gb-redRabit/Onda/commit/c3b3cfea2415bc98471bc4aa1f15ec25a84ce6db))
* **covers:** size artwork to the rendered tile and DPR ([7be7a98](https://github.com/gb-redRabit/Onda/commit/7be7a98cf735519e92913134247f5bed74778832))
* **settings:** explain the cover cache memory budget ([4ee8d89](https://github.com/gb-redRabit/Onda/commit/4ee8d89674c4b1989890e821eb2ccac581447fb7))

## [1.4.0](https://github.com/gb-redRabit/Onda/compare/v1.3.0...v1.4.0) (2026-12-01)


### Features

* **online:** customise the provider link browser ([c955141](https://github.com/gb-redRabit/Onda/commit/c955141278259079dd2bd78c29e12bc5cb9aeff1))
* **sidebar:** move tools into the bottom utility group ([08cecbc](https://github.com/gb-redRabit/Onda/commit/08cecbc2b0e64eb25623aef62ed65b47c3429d2b))

## [1.3.0](https://github.com/gb-redRabit/Onda/compare/v1.2.0...v1.3.0) (2026-11-22)


### Features

* **audio:** follow the theme in visualization colours ([631df6d](https://github.com/gb-redRabit/Onda/commit/631df6d7cb65328dad81c078eb49115c6c06eae4))


### Bug Fixes

* **explorer:** open videos without audio and survive media-grant errors ([975abc7](https://github.com/gb-redRabit/Onda/commit/975abc7e4784cd2e844ebb784bd897a4bf3f5dc5))

## [1.2.0](https://github.com/gb-redRabit/Onda/compare/v1.1.0...v1.2.0) (2026-11-21)


### Features

* **player:** show video transcode progress ([9e42288](https://github.com/gb-redRabit/Onda/commit/9e42288cb24d9ce13fb9a249bfd6be0c5491a0ea))


### Bug Fixes

* **audio:** keep layouts without ids from crashing the view ([71745e4](https://github.com/gb-redRabit/Onda/commit/71745e43f550301ae35071b9626b4d779d14fec2))
* bound settings imports, cap fs probes and keep panel teardown clean ([de4155a](https://github.com/gb-redRabit/Onda/commit/de4155afc5d9962a29c782a47e13713cc6d7d2f9))
* **image-viewer:** keep FileItem objects when capping the open list ([307b0fe](https://github.com/gb-redRabit/Onda/commit/307b0fee8a785423d6f7c59cb3aa2bae51a16be3))
* **image-viewer:** keep the lightbox responsive during fullscreen ([df06e90](https://github.com/gb-redRabit/Onda/commit/df06e90c93af857b94bf8d8f5052b88b97eef308))
* **library:** allow top-level folders as library roots ([246b2e6](https://github.com/gb-redRabit/Onda/commit/246b2e6fb153973c83ba82a9fed736574d2011c0))
* **library:** keep play history across rescans and flush writes before quit ([3897cb3](https://github.com/gb-redRabit/Onda/commit/3897cb352a0286802ebb52aeef66ab157311f1e7))
* **media:** stop blocking files in top-level folders ([463d572](https://github.com/gb-redRabit/Onda/commit/463d5720ca187ee0c573ce2d7cdd643249f7f818))
* **media:** transcode videos without libx264 ([31c8313](https://github.com/gb-redRabit/Onda/commit/31c831394ee9e41535eb9d015df19a6120fdc650))
* **media:** write tags through ffmpeg for non-MP3 containers ([9605987](https://github.com/gb-redRabit/Onda/commit/960598768f0ae5c5e9f951f752ffb0be9af544f7))
* **player:** keep transcode progress visible in fullscreen ([b9647da](https://github.com/gb-redRabit/Onda/commit/b9647da900e26010b7912adf5522017257067228))
* **player:** seek the real video element and stop double volume scaling ([f11b70a](https://github.com/gb-redRabit/Onda/commit/f11b70a83e42cf910b40c12f5527a5b9884735c8))
* **player:** show transcode progress only in the player overlay ([839536c](https://github.com/gb-redRabit/Onda/commit/839536c5bfe8a9910a58835a0e78bc3672b1c0a8))
* **plugins:** cap worker messages and API arguments on the host ([259fd32](https://github.com/gb-redRabit/Onda/commit/259fd3233851104e92345c04a7897c2379ba2e89))
* **security:** close path, IPC and trust boundary gaps ([e3078c4](https://github.com/gb-redRabit/Onda/commit/e3078c4774ec00e3acb8a465610a9f32a6c854f9))
* **tools:** keep a newer FFmpeg job when a stale one closes ([1fa9159](https://github.com/gb-redRabit/Onda/commit/1fa91599e47d7bf685f45ff046f17f5024d57b5f))
* **windows:** keep pinned windows above the taskbar ([293d355](https://github.com/gb-redRabit/Onda/commit/293d3550df374b515df8371f5f7c10a262870b4f))


### Performance Improvements

* **core:** send ticks for non-structural commands ([0ab8796](https://github.com/gb-redRabit/Onda/commit/0ab8796f9d25c2095c7948c8359518db4d6476b5))
* **explorer:** list Windows drives without PowerShell ([b5a4823](https://github.com/gb-redRabit/Onda/commit/b5a4823c0d738ac5e3b0bc1c342fc5adc3d7559b))
* **library:** persist scan changes as a patch ([944db0a](https://github.com/gb-redRabit/Onda/commit/944db0a04e150c3a6fb5e2908e26f16ecbc0cee2))
* **library:** send incremental library updates ([a3f513a](https://github.com/gb-redRabit/Onda/commit/a3f513ab2daca10dfe9dfad6b2b01bfba3b629e0))
* **media:** cache read-access checks per roots version ([decb928](https://github.com/gb-redRabit/Onda/commit/decb9284bbede1a933dfba35ea9992e595f6aec5))

## [1.1.0](https://github.com/gb-redRabit/Onda/compare/v1.0.1...v1.1.0) (2026-11-20)


### Features

* **main:** type shell IPC handlers against the contract ([487256e](https://github.com/gb-redRabit/Onda/commit/487256e48b907acbb323a09b5eb8551e7e447a35))
* **main:** type tools, discord and window IPC handlers ([7c3c41d](https://github.com/gb-redRabit/Onda/commit/7c3c41da988b0d0c49285abe4a6e04401d9f1899))
* **sources:** center the gallery download action next to play ([2291b09](https://github.com/gb-redRabit/Onda/commit/2291b091dc4b4a13eb9606aa3efc542b55ac5477))


### Bug Fixes

* **a11y:** parse template tags by quotes, not by the first &gt; ([9c01922](https://github.com/gb-redRabit/Onda/commit/9c0192201b5bb9d6cad76873f62412fd2d9806ae))
* **explorer:** scan duplicates when the panel mounts open ([f2b91c4](https://github.com/gb-redRabit/Onda/commit/f2b91c4d2f82145f82fdf7a573f65648cb631db2))
* **library:** keep budgeted files when the scan stops ([563f614](https://github.com/gb-redRabit/Onda/commit/563f614945dde16182bf27e2dba529f36a4dde86))
* **main:** do not mistake an encrypted IV for a JSON config ([c212f36](https://github.com/gb-redRabit/Onda/commit/c212f36b394d59fd536c563cca25069b862c423f))
* **main:** handle malformed redirects and pin dependency downloads ([a102676](https://github.com/gb-redRabit/Onda/commit/a10267651f1b2dad297a9ed9626afd68fa5a96e4))
* **main:** reject a legacy config that decrypts to non-JSON ([d1bc940](https://github.com/gb-redRabit/Onda/commit/d1bc9402f7f0ee3cc6d4958d346c90b7e9d26e14))
* **main:** serialize window mode changes and flush before restart ([65ca521](https://github.com/gb-redRabit/Onda/commit/65ca521a48be041562ebb6bc3413c7e157ea7acf))
* **main:** stop child processes and dedupe ffmpeg work ([192ad24](https://github.com/gb-redRabit/Onda/commit/192ad2467c3aea404377440ff4defbefa43b5a57))
* **main:** stop log write failures from re-queueing forever ([e671ad6](https://github.com/gb-redRabit/Onda/commit/e671ad6f525d688b4efd1a75db29163f47771279))
* **nav:** align sidebar icons with the view menu ([191f5df](https://github.com/gb-redRabit/Onda/commit/191f5dfb703c6e6b67c79ce11306b524bd873125))
* **player:** keep a pause that lands while the track is loading ([030a0eb](https://github.com/gb-redRabit/Onda/commit/030a0eba15a9eaa5520422be08108cccc3b7c82e))
* **renderer:** settle preview and playback races ([e312732](https://github.com/gb-redRabit/Onda/commit/e312732b5a21502fbc9ecfbb625cbbcb2055c432))
* **scripts:** ignore merge commits when tracing the release version ([282cbd5](https://github.com/gb-redRabit/Onda/commit/282cbd5293c4bfe31cd33ed50c50b02e04523deb))
* **scripts:** recognise handler wrappers in the IPC inventory ([c7984e4](https://github.com/gb-redRabit/Onda/commit/c7984e4109ead97742c1ebaf92a1697235776928))
* **security:** block file reads through media tags and covers ([1333c55](https://github.com/gb-redRabit/Onda/commit/1333c55eee7463ce22915bae674406df141e7352))
* **security:** block renderer access to app data subtrees ([af5902c](https://github.com/gb-redRabit/Onda/commit/af5902c2178abf8d765cb17dd5680ba4b08926e2))
* **security:** harden preview, zip and plugin allowlists ([b2b2e21](https://github.com/gb-redRabit/Onda/commit/b2b2e2124b14ca6be557414a166ddf01458ce7e6))
* **security:** harden the plugin worker sandbox chain ([3f58d0a](https://github.com/gb-redRabit/Onda/commit/3f58d0af49e839bf4502b2b9dad88c51ff7f1df4))
* **security:** validate yt-dlp targets and reject CR/LF paths ([0c475f5](https://github.com/gb-redRabit/Onda/commit/0c475f52e7104d4f2e4e9e22f3aaeb01fbd9b369))
* **sources:** match the selected entry by id, not only by reference ([95748a5](https://github.com/gb-redRabit/Onda/commit/95748a5c69d23ebaa8e358928f5c328c8582671d))
* **sources:** seed query params draft on lazy mount ([267905d](https://github.com/gb-redRabit/Onda/commit/267905de11b168664e3208018e0ccdb2eca16838))
* **ui:** center play overlay on media cards ([cc4a08f](https://github.com/gb-redRabit/Onda/commit/cc4a08fad40089e51f9a3c7906ed40550d6aa50a))


### Performance Improvements

* **app:** trim standalone window boot and hot-path sync I/O ([0fdcb98](https://github.com/gb-redRabit/Onda/commit/0fdcb98800e316321cf9f1ad45e277885b7f8ecb))
* **main:** bound scan and waveform concurrency, quiet idle core ticks ([5a4c7b7](https://github.com/gb-redRabit/Onda/commit/5a4c7b7f861c966a43e4894145fa6bb885b93550))
* **main:** inflate subtitle archives off the synchronous path ([4bb6d56](https://github.com/gb-redRabit/Onda/commit/4bb6d5664b91b08bd99f934564ed708584260d90))
* **player:** shallow track arrays and cache encoder detection ([ad6248b](https://github.com/gb-redRabit/Onda/commit/ad6248bb1749aab89c705f9dfdfa22f1cdf6b8d9))
* **views:** lazily load explorer, sources and online panels ([16953ee](https://github.com/gb-redRabit/Onda/commit/16953ee52f9d9f3d4118064d9cebf15f1181e57b))

## [1.0.1](https://github.com/gb-redRabit/Onda/compare/v1.0.0...v1.0.1) (2026-11-18)


### Bug Fixes

* **ci:** publish only existing update manifests ([93da3fb](https://github.com/gb-redRabit/Onda/commit/93da3fbb08a0b63e56721bb2a2dfb79b86137d15))

## 1.0.0 (2026-11-18)


### Features

* **audio:** add favorite and technical layout elements ([5868923](https://github.com/gb-redRabit/Onda/commit/58689235747c97f5bd23408d4e6d9e04737ef3b8))
* **audio:** clearer layout editor controls ([2a36ace](https://github.com/gb-redRabit/Onda/commit/2a36acee4f3c9a7c9d3a61a9e6da0be384962bed))
* **audio:** undo and cancel layout edits ([c1737f5](https://github.com/gb-redRabit/Onda/commit/c1737f5f38ed3c6b18916edd6f9673ff44f1ca4f))
* **compact:** add audio PiP and full app switch ([9edb3b5](https://github.com/gb-redRabit/Onda/commit/9edb3b51820a20fd431fa86409bf4615eb105655))
* **compact:** add compact shell with tracks queue and albums ([7a9e41d](https://github.com/gb-redRabit/Onda/commit/7a9e41d393498e9b65bf4ec257a3d3c9109cdea4))
* **compact:** add error states and keyboard a11y ([0f8090d](https://github.com/gb-redRabit/Onda/commit/0f8090d9b8b06153a43d00d37049befdee111414))
* **compact:** finish p2/p3 polish and fix queue reorder ([ccc6d2c](https://github.com/gb-redRabit/Onda/commit/ccc6d2ca6524fc968c14bbd2a116af93cafafdd9))
* **compact:** localize tray and virtualize album tracks ([34c62a9](https://github.com/gb-redRabit/Onda/commit/34c62a9d132d69abf34f44506bd116213646d618))
* **compact:** persist pin, add shortcuts and virtualize lists ([6456839](https://github.com/gb-redRabit/Onda/commit/6456839a7e3dc3b6ebe551e06b9c1ce3e303ac70))
* **compact:** play video locally in core shell ([1992705](https://github.com/gb-redRabit/Onda/commit/1992705c516e8e7b35698b2a19e1c3ca24f85424))
* **compact:** restore playback session across starts and mode switch ([c2f7eb6](https://github.com/gb-redRabit/Onda/commit/c2f7eb6a85129b94eab2a791aceff0a1009b3c66))
* **compact:** scope media session to active shell and enrich session ([84df043](https://github.com/gb-redRabit/Onda/commit/84df043611cc8fc2a35d686f594f1de04be1d917))
* **compact:** show video covers for audio tracks ([ec8ce58](https://github.com/gb-redRabit/Onda/commit/ec8ce58987b1999cfa767602e801af9dc9572efb))
* **compact:** start from saved mode and switch shells ([3d13a6f](https://github.com/gb-redRabit/Onda/commit/3d13a6fed5c039219351b41d418332b531806b2b))
* **compact:** sync appearance and add top mode switch ([82f0573](https://github.com/gb-redRabit/Onda/commit/82f05738c55b2efbd75cfd629e663751160da201))
* **core:** make hidden core own audio playback state ([acb5d63](https://github.com/gb-redRabit/Onda/commit/acb5d63899410edbd1970cf759a66efe50ea7161))
* **core:** recover hidden core after renderer crash ([d29ddb7](https://github.com/gb-redRabit/Onda/commit/d29ddb7f322057ba0d9acba4f8a0dcf296953ab0))
* **core:** spike hidden playback core for compact mode ([af5e7e4](https://github.com/gb-redRabit/Onda/commit/af5e7e4ba58e30bab9a9e1a42ee470b3578798db))
* **core:** stream visualizer data and record core plays ([ce38f30](https://github.com/gb-redRabit/Onda/commit/ce38f30f9f5b0bc60305621e3f106637f11879ee))
* **covers:** play video covers on hover in grids ([2448f31](https://github.com/gb-redRabit/Onda/commit/2448f31f651df47c1800704407365c69e4263331))
* **discord:** optionally publish local cover art ([18c0fc7](https://github.com/gb-redRabit/Onda/commit/18c0fc77fa14474d1ae36ec09858545b51e4f897))
* **downloads:** densify rows and move details into a menu ([8bf58d7](https://github.com/gb-redRabit/Onda/commit/8bf58d72b929ec7a00fe4a7be820727db0a1abb5))
* **downloads:** pick the output folder with switches ([bce1117](https://github.com/gb-redRabit/Onda/commit/bce1117585e2c05448dbe1e01c5babbab4f7458d))
* **downloads:** split the config dialog into tabs and preview filenames ([61ce06c](https://github.com/gb-redRabit/Onda/commit/61ce06cbe8441c43d5777555016e69cbefe3ec65))
* **downloads:** unify config dialog fields and trim input ([0313364](https://github.com/gb-redRabit/Onda/commit/0313364296243e8f5219ecb02c7370564cbeef83))
* **explorer:** add a details pane for the current selection ([d561f49](https://github.com/gb-redRabit/Onda/commit/d561f4988c6d3127194936dad6bcf92b20e50b28))
* **explorer:** collapse navigation pane in narrow windows ([99349d9](https://github.com/gb-redRabit/Onda/commit/99349d90c6724fc9f5b9a2ab4cbdde05595f8900))
* **explorer:** one selection style and calmer tiles ([e23acbc](https://github.com/gb-redRabit/Onda/commit/e23acbc92cbf20ab4384383e740696aa04941ecc))
* **explorer:** show drive usage with free space bars ([dbd8cf4](https://github.com/gb-redRabit/Onda/commit/dbd8cf4e0ebfa6c361b4439e1ff0b34ade3dc8f6))
* **explorer:** show the full path in the window title ([cd4177f](https://github.com/gb-redRabit/Onda/commit/cd4177f6b7bd34bd838e4c778316e656e3f9c13f))
* **explorer:** toggle hidden and system files ([a76b87b](https://github.com/gb-redRabit/Onda/commit/a76b87b3bc8f85f456ded41fe163edcca8178373))
* **layout:** collapse sticky headers while scrolling ([33a4345](https://github.com/gb-redRabit/Onda/commit/33a43455018e1d08541c707d0471aa3e57882331))
* **layout:** one titlebar search and clearer status signals ([4b7861c](https://github.com/gb-redRabit/Onda/commit/4b7861ccf23642a42444a3c0e6dddbc9a30a8bcc))
* **online:** make queueing visible and drop link noise ([ddff1a6](https://github.com/gb-redRabit/Onda/commit/ddff1a6f50748e51705c8e7a9aba859c034ed647))
* **online:** tighten results, subscriptions and links ([c747971](https://github.com/gb-redRabit/Onda/commit/c747971b5250162ba1173930e7a367f72a9aa1be))
* **player:** clearer controls and translated visualization panel ([0852888](https://github.com/gb-redRabit/Onda/commit/085288841d7d39e2218fae35a2743ec2e7b4752f))
* **player:** give the visualization panel a title and close action ([837dd91](https://github.com/gb-redRabit/Onda/commit/837dd9193601edcd1c674a9389c162cc2aa8c619))
* **player:** surface playback failures and unify the viewer switches ([285724a](https://github.com/gb-redRabit/Onda/commit/285724a3a27a5465d4421f5751eee2bb9773aee2))
* **settings:** make compact startup discoverable ([a0dd84e](https://github.com/gb-redRabit/Onda/commit/a0dd84e7ea29154263dd66a570bcdfb58834d6bc))
* **settings:** make the overview navigable ([697c280](https://github.com/gb-redRabit/Onda/commit/697c2802b65ae2742892c52404567d12d69c755b))
* **settings:** show the rail only when a tab is open ([7040976](https://github.com/gb-redRabit/Onda/commit/70409764770271e165299590f440b1fa5e0fc934))
* **settings:** split status bar context and add fast library scan ([e6eee45](https://github.com/gb-redRabit/Onda/commit/e6eee459964ee6df59c440f54798845666bb3dd0))
* **sources:** edit query params in a dialog and calm the tiles ([2eaf190](https://github.com/gb-redRabit/Onda/commit/2eaf1900a3ad023a962d653b3987efa5b0f06250))
* **theme:** expose glass blur as a theme setting ([dc91348](https://github.com/gb-redRabit/Onda/commit/dc913485b04a324e6987944bd7dc19c4197ad121))
* **theme:** rounder defaults and token-driven depth ([e46ab5b](https://github.com/gb-redRabit/Onda/commit/e46ab5bf7f6ef4158d7b0e91c869df01b4ecf3ed))
* **theme:** tune depth and grain with sliders ([d122791](https://github.com/gb-redRabit/Onda/commit/d122791aca8fe2f3d97ce74aa4140aa59076710a))
* **tools:** choose files before opening a tool from the hub ([65e8ee6](https://github.com/gb-redRabit/Onda/commit/65e8ee602a58913eb476ac493125c8aaa9536ae2))
* **tools:** group tool cards by media kind ([271682f](https://github.com/gb-redRabit/Onda/commit/271682f6fb63452bfcb83d467e25c7722392a21b))
* **tools:** in-app file selection before launching a tool ([70e9dd4](https://github.com/gb-redRabit/Onda/commit/70e9dd4564b88de249bbc91c1acc5ea5f10bec62))
* **tools:** open tools from the explorer context menu ([b3aa52c](https://github.com/gb-redRabit/Onda/commit/b3aa52c8e299412a52ac07a75cb1c4abe69dc6a3))
* **ui:** add Badge, Tooltip and SegmentedControl ([0eba560](https://github.com/gb-redRabit/Onda/commit/0eba5602059d8e3f3840e79ce6337b5c8ee757d6))
* **ui:** add cn() and the first Button primitive ([7056318](https://github.com/gb-redRabit/Onda/commit/7056318b5b1ef48ae07b49902d46827af393a54c))
* **ui:** add desktop interaction defaults and shared utilities ([1587a27](https://github.com/gb-redRabit/Onda/commit/1587a276f87d753724a87524506033e4fa614495))
* **ui:** add form primitives and extend the tool window shell ([3a9dd54](https://github.com/gb-redRabit/Onda/commit/3a9dd544427e6cbaaebbc03cd73a33b67c9946f3))
* **ui:** add Switch, Input and FormField ([26acad8](https://github.com/gb-redRabit/Onda/commit/26acad81be1fc261cd92f6ed48104b966a923f96))
* **ui:** close ModalShell on escape by default ([f65958f](https://github.com/gb-redRabit/Onda/commit/f65958f728f1def892c765b6ce537a31c646be0a))
* **ui:** cross-fade routes with the View Transitions API ([ea7d944](https://github.com/gb-redRabit/Onda/commit/ea7d944c50533ac94470c3e59db9062a167284c1))
* **ui:** polish application top bar and menus ([b1fd910](https://github.com/gb-redRabit/Onda/commit/b1fd9108d7c2f6c8a1b24176e828f70179d95657))
* **ui:** rebuild the home view around a hero and bento grid ([4a7b106](https://github.com/gb-redRabit/Onda/commit/4a7b106947c96f49efc9bf77dbdd05236ea05fa5))
* **ui:** tidy tools hub and settings navigation ([6cfd46e](https://github.com/gb-redRabit/Onda/commit/6cfd46ef51b4fd169ace09fa6eab95db6c2afa17))
* **ui:** tighten page chrome and card density ([8d940d3](https://github.com/gb-redRabit/Onda/commit/8d940d30ce0af85e799be8674c669027a65d3ff1))


### Bug Fixes

* **a11y:** complete context menu keyboard and checkbox semantics ([398f28f](https://github.com/gb-redRabit/Onda/commit/398f28f947fcb23334c7676b9135c9e9e6b56a52))
* **a11y:** keep focus outlines visible in forced-colors mode ([0b09e2c](https://github.com/gb-redRabit/Onda/commit/0b09e2c8baf0d3221628547968002883ac76fafa))
* **a11y:** remove nested controls from track and media cards ([e348b63](https://github.com/gb-redRabit/Onda/commit/e348b63ed473bc9bc3af8d40381ecf7bc8b8c63d))
* **a11y:** wire tab lists to their tab panels ([a496b06](https://github.com/gb-redRabit/Onda/commit/a496b0685a6a64e6451f37852ba5ed934230f09e))
* **audio:** make progress variants reach the live layout ([cd17998](https://github.com/gb-redRabit/Onda/commit/cd1799806d26ae32b5de625f09042418832c3ec0))
* **audit:** cache plugin digests and observe image grid ([aa5eefc](https://github.com/gb-redRabit/Onda/commit/aa5eefce1695ecdd8f5b140b9572b1d2a6664fae))
* **audit:** lazy PiP subtitles, watcher lifetime and clean shutdown ([2cee64a](https://github.com/gb-redRabit/Onda/commit/2cee64adbd0edfc1efc9a008b2d99fb6df25bc86))
* **build:** ad-hoc sign the macOS bundle so it launches ([6860352](https://github.com/gb-redRabit/Onda/commit/68603526799dc4cea2a745835d691c32a652a964))
* **ci:** recognize runner temp paths and skip native dev optional ([30cf3e5](https://github.com/gb-redRabit/Onda/commit/30cf3e5e07c4021068b76608c87519dc6b9c11ad))
* **compact:** harden renderer recovery and audio-only queue ([73989aa](https://github.com/gb-redRabit/Onda/commit/73989aa4152eb9630fcfa08d9d07afb8d9fb23bf))
* **compact:** rely on auto audio PiP and add mode switch ([520c482](https://github.com/gb-redRabit/Onda/commit/520c482bfd7c0826659026d2f052feea725f8dbd))
* **context-menu:** focus real menu buttons and harden scroll guard ([7291601](https://github.com/gb-redRabit/Onda/commit/7291601da19973f06755cfc1f37d8f38cd8b8ca3))
* **context-menu:** keep submenu clicks working ([7b51e96](https://github.com/gb-redRabit/Onda/commit/7b51e96c43d894280de6bb3c577cb2fc07af62c8))
* **context-menu:** keep submenu open while moving the cursor into it ([b129bbd](https://github.com/gb-redRabit/Onda/commit/b129bbd918bb77f2e209a0bd4447dcf8bee4089f))
* **core:** refcount core visualizer subscriptions ([c0bd77b](https://github.com/gb-redRabit/Onda/commit/c0bd77b4adc5248b4b45325c0ef09c1477463e1b))
* **covers:** cross-fade still frames into animated covers on hover ([aa0fd9c](https://github.com/gb-redRabit/Onda/commit/aa0fd9cd5734981ac9c6f896b4ef68e6fab17390))
* **covers:** keep sibling videos as the animated cover source ([8d38713](https://github.com/gb-redRabit/Onda/commit/8d3871335b8f221e4f580bc245b07d0638b62003))
* **covers:** keep video covers in players, still frames in grids ([0c05c3f](https://github.com/gb-redRabit/Onda/commit/0c05c3fb2fba66cf520901c4448cf118753f8d37))
* **covers:** never stream video files as grid covers ([1dbbe4d](https://github.com/gb-redRabit/Onda/commit/1dbbe4d15c5fd981cb4a569d1350f0e636249e86))
* **deps:** retry slow yt-dlp version probes ([ba6e31a](https://github.com/gb-redRabit/Onda/commit/ba6e31a47c7ce2a30210676632f635ea7128eb4d))
* **downloads:** keep video status lookup reactive ([e51c1fc](https://github.com/gb-redRabit/Onda/commit/e51c1fc237d7a220c7231b9e314a0fa7d7f5a382))
* **downloads:** validate resolved output and atomic tool install ([0f578b5](https://github.com/gb-redRabit/Onda/commit/0f578b55dbf497a0267bbb625aa8be9bf704af77))
* **explorer:** separate the drive list from a drive root ([d0d7fd3](https://github.com/gb-redRabit/Onda/commit/d0d7fd32d07ab6fe86ce6f17b414cd160f2b39f8))
* **fs:** resolve symlinks and protect profile roots ([2f14df6](https://github.com/gb-redRabit/Onda/commit/2f14df6b616848c8e50468dd5eea2c17ef866ca7))
* **home:** hide the play-count badge until two plays ([08381a0](https://github.com/gb-redRabit/Onda/commit/08381a0eed1a6cfbf176354b9c7c64b1766f427f))
* **home:** show still covers on the top cards and harden frame capture ([712efdd](https://github.com/gb-redRabit/Onda/commit/712efdd59e95c8c2c266bf9ad814b3bb05ee111d))
* **i18n:** inflect counts and stop pairing numbers with fixed nouns ([3bfe36f](https://github.com/gb-redRabit/Onda/commit/3bfe36f5e0cac0998fbe30731b56e596b4b0d1cd))
* **image-viewer:** keep the lightbox above a pinned main window ([7ca9a40](https://github.com/gb-redRabit/Onda/commit/7ca9a40a2d79b2f0cd45026658020801cf8deca5))
* **library:** guard playlist selection against missing tracks ([710c08f](https://github.com/gb-redRabit/Onda/commit/710c08fc99d5a23d1c6cfaeb37b8079a71b533eb))
* **library:** initialise cover cache state before immediate watch ([65f2c94](https://github.com/gb-redRabit/Onda/commit/65f2c949319c3c7beb85132b5ae26a4ca6152d36))
* **library:** keep tab icons when labels no longer fit ([d58abdb](https://github.com/gb-redRabit/Onda/commit/d58abdb5778918646c9d229975c54c2f876252d4))
* **library:** keep tab labels readable at any width ([38398b5](https://github.com/gb-redRabit/Onda/commit/38398b53d21a54ded757f5c21415de071dcead56))
* **library:** never clip tab labels when the system font is wider ([dd16994](https://github.com/gb-redRabit/Onda/commit/dd1699439c6648412d27746c3145701d0cf1ecdb))
* **library:** stop repeating the artist as the album ([ef627d0](https://github.com/gb-redRabit/Onda/commit/ef627d02bc3b0b2302062fc4be122e3a0a0aaa5f))
* **library:** stretch compact tab icons across the bar ([03a4bdd](https://github.com/gb-redRabit/Onda/commit/03a4bdd272bac574d31c89afca71c82f4ed1d458))
* **library:** translate missing metadata groups in the UI ([d804c00](https://github.com/gb-redRabit/Onda/commit/d804c000fa882c187147aea5b4d4b377c6c6a143))
* **main:** harden storage, splash, archives and streams ([a4562a1](https://github.com/gb-redRabit/Onda/commit/a4562a13e52e2eb7f398752ebb4db21924d1ea63))
* **media:** parse posix paths and tighten origin policy ([5d9794f](https://github.com/gb-redRabit/Onda/commit/5d9794f3fad51f78dde909956e5e67bbd541954e))
* **media:** reject sensitive external roots in addAllowedRoot ([9c4d6ba](https://github.com/gb-redRabit/Onda/commit/9c4d6ba922cd6a20fc76037e0355b00df7d5a82e))
* **menus:** repair keyboard, image and separator regressions ([4fd2acd](https://github.com/gb-redRabit/Onda/commit/4fd2acdc376bb259a51b2911e204d27aa5a70e68))
* **online:** react to active changes in OnlineIconButton ([f47094a](https://github.com/gb-redRabit/Onda/commit/f47094a8d07015408ce78919a46928b79900f2f7))
* open downloads by file type ([edb7096](https://github.com/gb-redRabit/Onda/commit/edb7096e0d083296b2d4d7d7b40b260cc5792181))
* **player:** batch duration updates and clear pending streams ([c7a9b60](https://github.com/gb-redRabit/Onda/commit/c7a9b602552f333541e15482420021db4892f145))
* **player:** enforce audio A-B in every view ([72ae396](https://github.com/gb-redRabit/Onda/commit/72ae39637768a7947efe54de47acb975518e5449))
* **player:** reinitialize video subtitles on track change ([626869f](https://github.com/gb-redRabit/Onda/commit/626869f60960628f5634bf04ded47ea9b437faa3))
* **player:** stop video instead of auto PiP on leave ([3133bb9](https://github.com/gb-redRabit/Onda/commit/3133bb9a8c33f00a01324193c50b76c184169579))
* **renderer:** clean up listeners and preserve session state ([23506de](https://github.com/gb-redRabit/Onda/commit/23506de1470d9eb471f7425500e913bd4d88c519))
* **security:** allow wasm data URLs in renderer CSP ([78d2e2f](https://github.com/gb-redRabit/Onda/commit/78d2e2f1c7fd5dc7a284b2e9305cb82941e36fc7))
* **security:** canonicalize ipv4-mapped network addresses ([99306ce](https://github.com/gb-redRabit/Onda/commit/99306ced11650d4cb798a611bcea61eaa9d76a83))
* **security:** harden plugin storage and validate saved scans ([deefe7a](https://github.com/gb-redRabit/Onda/commit/deefe7a1289fcfc82fff1a3676f08ef020f66644))
* **shell:** exit when close-to-tray is disabled ([b93c15b](https://github.com/gb-redRabit/Onda/commit/b93c15ba703489c235d5268c3b6245e52960a3c7))
* **streams:** respect local selection during play-all ([33a6b2b](https://github.com/gb-redRabit/Onda/commit/33a6b2b36b5a362591953c942993619bf00872d7))
* **subtitles:** single-flight font query load ([e8e961a](https://github.com/gb-redRabit/Onda/commit/e8e961a07689ad7df9a0a0f854bca9281430a4e2))
* **tests:** make temp path assertion platform-aware ([05010f8](https://github.com/gb-redRabit/Onda/commit/05010f871d1eab18964790cae275c5c18f4b8ca7))
* **tools:** allow media from system temp and add queue actions ([28b131d](https://github.com/gb-redRabit/Onda/commit/28b131d4287145e5145d21871a12324867f00d87))
* **tools:** avoid flashing the picker before preselected files load ([22c435a](https://github.com/gb-redRabit/Onda/commit/22c435ab6e56cf86f2474a322e506acf737b0cd0))
* **ui:** reconnect virtual grids and refresh thumbnails ([c4d9d5a](https://github.com/gb-redRabit/Onda/commit/c4d9d5a70efbc18570311cb36cf1700dd3c08474))
* **ui:** satisfy the empty-catch check in the transition guard ([fdea011](https://github.com/gb-redRabit/Onda/commit/fdea0115c6abe3627c91b9a4ba0eb50847c341b5))
* **windows:** keep tool windows and image viewer above the app ([104283a](https://github.com/gb-redRabit/Onda/commit/104283a7e2fc3e3387b4e0566fda076943e4f8a6))


### Performance Improvements

* assert startup budget in smoke E2E ([7b31225](https://github.com/gb-redRabit/Onda/commit/7b31225c8df2bf3979546993829b6b0ccc27bd50))
* **covers:** keep more covers and thumbnails in memory ([d576398](https://github.com/gb-redRabit/Onda/commit/d576398173c2828390877e305b84c366c6868211))
* **covers:** persist still frames and queue extraction ([3a1e608](https://github.com/gb-redRabit/Onda/commit/3a1e608473f36c36ab025fbe2e7275144c1ccb40))
* cut startup, PiP and cover-cache costs ([bd6bf77](https://github.com/gb-redRabit/Onda/commit/bd6bf77c1233704ac0aa55e2a9182d3cfb820c3f))
* lazy-load sharp and music-metadata in main ([db307ba](https://github.com/gb-redRabit/Onda/commit/db307bac2ff7a1521fec9371b199c1c63f6dfcd6))
* **pip:** release idle audio PiP window ([8db7a1f](https://github.com/gb-redRabit/Onda/commit/8db7a1f253a71658dd5167df574a591e7bd7c51b))
* run cover-cache cleanup without blocking boot ([8b4701c](https://github.com/gb-redRabit/Onda/commit/8b4701c608ef896b8e5d7c8dbce164b87cbfea83))
* **tools:** cache image studio base canvas ([ae97872](https://github.com/gb-redRabit/Onda/commit/ae97872427d0fff24c2025cc6ba68c2c0c696bc0))

## [0.10.0](https://github.com/gb-redRabit/Onda/compare/v0.9.0...v0.10.0) (2026-10-27)


### Features

* finish backlog batch and add media tools suite ([447ad5c](https://github.com/gb-redRabit/Onda/commit/447ad5ca3db133cef8ebfdeb3204c33d5c5b56f4))
* finish backlog batch and add media tools suite ([f0d4332](https://github.com/gb-redRabit/Onda/commit/f0d433215f6a43af713c61d30cbc32c0014ee809))


### Bug Fixes

* **deps:** bump vulnerable deps and ensure electron binary on install ([91f69e2](https://github.com/gb-redRabit/Onda/commit/91f69e23a1b11523f2490f91d543bddfcad3c658))

## [0.9.0](https://github.com/gb-redRabit/Onda/compare/v0.8.0...v0.9.0) (2026-10-16)


### Features

* **a11y:** move audio-layout elements with the keyboard ([330df8b](https://github.com/gb-redRabit/Onda/commit/330df8b5d025a35efba4ef804cdea5f3a4b4ea48))
* **audio:** adjustable shelf slope (S) via IIR filters ([13c3ab8](https://github.com/gb-redRabit/Onda/commit/13c3ab80cb799e2b031bbaeb8ee1d92eb452f77d))
* **audio:** audio delay offset + download speed limit in the toolbar ([0919ca2](https://github.com/gb-redRabit/Onda/commit/0919ca2c8a0af7782d01cafa82792c9eb5a4256b))
* **audio:** colour-code EQ bands and drag points on the curve ([630975d](https://github.com/gb-redRabit/Onda/commit/630975d5253f81d73f1fef6cfd6561d7a622848e))
* **audio:** editable EQ shortcuts in Settings ([568f729](https://github.com/gb-redRabit/Onda/commit/568f7297cf2582b512c0dd64b69de77f3f6b9f90))
* **audio:** EQ curve reflects the preamp ([225e277](https://github.com/gb-redRabit/Onda/commit/225e277afd00904ef5e9910fc208869debcbdbe8))
* **audio:** EQ frequency snap and band solo ([223dde3](https://github.com/gb-redRabit/Onda/commit/223dde30caa9d7f90e89ad96ba428bb3f24a63bb))
* **audio:** EQ preamp, bypass, grid, numbered bands, interactions, custom presets, live spectrum ([08dfc82](https://github.com/gb-redRabit/Onda/commit/08dfc821b809e99dc46de11e7b8054ae18c2ae8b))
* **audio:** exact EQ curve, typed markers, tighter layout, hide-sliders toggle ([2ee7f5c](https://github.com/gb-redRabit/Onda/commit/2ee7f5ca62b30f7755cad4c32b78d8a7530869f1))
* **audio:** graphical parametric EQ (response curve + sliders) ([0e1a4ad](https://github.com/gb-redRabit/Onda/commit/0e1a4ad7a6c3e559971d9ef21d15acd1d4a688ca))
* **audio:** night mode (dynamic compression + dialogue boost) ([1d13372](https://github.com/gb-redRabit/Onda/commit/1d13372b12ad89ade5ddb3bf80775c40f976893c))
* **audio:** parametric equalizer (editable frequency/Q, add/remove bands) ([7ab8bb3](https://github.com/gb-redRabit/Onda/commit/7ab8bb342663dd4a64451fbc516679ccc9d60613))
* **audio:** per-band enable/disable and mono monitoring ([3e1fec3](https://github.com/gb-redRabit/Onda/commit/3e1fec378b06cb544d8a124743d69fc4fc29da9c))
* **audio:** persist the parametric EQ in settings ([244c676](https://github.com/gb-redRabit/Onda/commit/244c6764e75980043fd2936383576d591d78601f))
* **audio:** single-colour EQ by default with opt-in multicolour; borderless band cards ([f1bd10a](https://github.com/gb-redRabit/Onda/commit/f1bd10a16181de11322ad605a618bb1547eda64e))
* **explorer:** real FFmpeg frame thumbnails for videos ([52185a5](https://github.com/gb-redRabit/Onda/commit/52185a5743cf819696b0685ab72f57aa27dc3eb5))
* **library:** smart folders (virtual views) ([c36f109](https://github.com/gb-redRabit/Onda/commit/c36f1091731dd48b0191986b136f0991f7be0c6b))
* **player:** A-B repeat loop (audio and video) ([a9875de](https://github.com/gb-redRabit/Onda/commit/a9875de6754f2ddadc9d05551ba9179889416327))
* **providers:** folder cache + limits, fix link-sub refresh, tidy stream contract ([9ea4ece](https://github.com/gb-redRabit/Onda/commit/9ea4ecea8378447d47c50130fa60df40d6672c1f))
* **providers:** link providers + YouTube/channel/cover download fixes ([2bb9ce8](https://github.com/gb-redRabit/Onda/commit/2bb9ce805bb517b3a3e63314c3f06adfa52b3070))
* **sources:** stream source media through the media-server proxy ([0413793](https://github.com/gb-redRabit/Onda/commit/0413793ff410d1621ce747439de6f55bf35cfa20))
* **subtitles:** allow Google Fonts fetches and decode CP1250 subtitles ([dbb4c27](https://github.com/gb-redRabit/Onda/commit/dbb4c274a42ec13b390cbb3d14c79aa23c008973))
* **subtitles:** AnimeSub as a third online provider ([44e34c0](https://github.com/gb-redRabit/Onda/commit/44e34c083a91c20448fab0dc9eb3e0a5116e7af7))
* **subtitles:** delay controls in Settings, player modal and PiP ([9c0d66f](https://github.com/gb-redRabit/Onda/commit/9c0d66fea9a863f9b4e8fa49dc576c66f2c4b21d))
* **subtitles:** live subtitle delay/offset with shortcuts and HUD ([4f721da](https://github.com/gb-redRabit/Onda/commit/4f721da9e708e78833d99e3d7853d4b83664ab23))
* **subtitles:** NapiProjekt (Polish subtitles by file hash) ([fffbf1f](https://github.com/gb-redRabit/Onda/commit/fffbf1fc97ab77ed667087f9354d545d286aa593))
* **subtitles:** OpenSubtitles online search and download ([6a9b185](https://github.com/gb-redRabit/Onda/commit/6a9b185d238faa403a4a485d2aeff622b7474fb6))
* **subtitles:** persist subtitle delay and stream search results as they arrive ([d0bb8e5](https://github.com/gb-redRabit/Onda/commit/d0bb8e5db63594b7c2d6f62dcb60c5c56e9956f6))
* **subtitles:** persistent MKV font cache + Settings tab ([b4e1272](https://github.com/gb-redRabit/Onda/commit/b4e12726ed2a507074daf68ce3948b8e35cee83f))
* **subtitles:** right-side subtitle panel with inline online search ([4d7ce66](https://github.com/gb-redRabit/Onda/commit/4d7ce66e9dd2c5b8c6547d693b8e5818d5162ede))
* **subtitles:** tag each search result with its provider (NP/OS) ([b8cc538](https://github.com/gb-redRabit/Onda/commit/b8cc538945e18c18f0be211f0cc5b1dbed01177b))
* **theme,ui:** readable accent-text token and an 11px font floor ([b642b9e](https://github.com/gb-redRabit/Onda/commit/b642b9eb06e7daa45eed08ca0a16150706ff143c))
* **video:** frame stepping and PNG screenshot ([36f7545](https://github.com/gb-redRabit/Onda/commit/36f7545c5737f38555fbecbc3962e34f79ac9c18))


### Bug Fixes

* **a11y,theme:** label setting sliders and repair dead theme utilities ([33f7511](https://github.com/gb-redRabit/Onda/commit/33f7511e96b3439a0df6f8f74dd1eb5ad1332c39))
* **a11y:** label PiP controls and nameless form fields ([950e62d](https://github.com/gb-redRabit/Onda/commit/950e62da92c3212d3a4ab4a6a793e91a0a89ea87))
* **a11y:** label the remaining source-builder fields ([a2474e2](https://github.com/gb-redRabit/Onda/commit/a2474e26059df8df68c9c552632fa05d6fbd6dd3))
* **a11y:** reveal hover-only action overlays on keyboard focus ([4e73aea](https://github.com/gb-redRabit/Onda/commit/4e73aea2b1c362b53d285d77eb6b1918413f147e))
* **a11y:** tab keyboard navigation, source field labels, contrast floor ([608928b](https://github.com/gb-redRabit/Onda/commit/608928be8d26cb8d2c6f91ba37d947b971a81a8f))
* **a11y:** wizard Escape/backdrop dismiss without permanent skip, progressbar role ([16d2aa1](https://github.com/gb-redRabit/Onda/commit/16d2aa1530a12b3e584af66fc4f74ceb907fe03a))
* **audio:** borderless EQ markers, on-screen context menu, hide Q for shelves ([322b452](https://github.com/gb-redRabit/Onda/commit/322b4528f583d96617d440064f2ea387f6c3e0cd))
* **audio:** debounce the EQ chain rebuild to stop dropouts while adjusting ([5041ef7](https://github.com/gb-redRabit/Onda/commit/5041ef7a207c9a40d278e5be8f2db873dcb7e925))
* **audio:** keep the EQ band menu above the band rows ([49cd2de](https://github.com/gb-redRabit/Onda/commit/49cd2de4a3922b6245d7210d5b58039e6d3e8e5f))
* **boot:** register app IPC before the window shows, stop replaying opened files ([6e56f44](https://github.com/gb-redRabit/Onda/commit/6e56f44965f8fe47d6c3479c71da15a759650cd5))
* **downloads:** atomically replace media and validate untrusted cover spec ([bc6516e](https://github.com/gb-redRabit/Onda/commit/bc6516e23eb2cbe622ec66c0704a7178c7aa2e53))
* **downloads:** keep post-processing failures non-fatal ([6c6c184](https://github.com/gb-redRabit/Onda/commit/6c6c18440a7374f8bdcdc91bdd252b04196cf015))
* **library:** correct 'has cover' detection for smart folders ([608a5fe](https://github.com/gb-redRabit/Onda/commit/608a5fe7b15cc6789e94c9dae588fdf69fc74a19))
* **library:** show only played audio in recent and most-played ([7fa14a3](https://github.com/gb-redRabit/Onda/commit/7fa14a304fff11b31c04059a1008a8e20bf05eee))
* **library:** split same-named albums by album artist ([f6e7253](https://github.com/gb-redRabit/Onda/commit/f6e725397afcb1f028b04d76d02a1d1f5b3e71fb))
* **main:** atomic state stores, download progress throttle, media-server file streaming ([0b5aa41](https://github.com/gb-redRabit/Onda/commit/0b5aa417ef31ba5a5dbe2c5a2ffbf40601a2db22))
* **media:** gate cover embedding by container format ([9cb7c10](https://github.com/gb-redRabit/Onda/commit/9cb7c10bd4895a86811c86214dcc80a4eccb045e))
* **media:** pass upstream 416 through and use res close for disconnect ([31fb2d0](https://github.com/gb-redRabit/Onda/commit/31fb2d06e0cbadb54ffc5db4fa034acb1ca0c824))
* **musicbrainz:** restrict cover-art redirects to trusted hosts ([26852f2](https://github.com/gb-redRabit/Onda/commit/26852f21b0060ee55026f0d143622305def48537))
* **online:** return created tasks from submitJobs so retry works without a videoId ([9de7db3](https://github.com/gb-redRabit/Onda/commit/9de7db3c88b5f5104da1d50b7a65e2aea63a1511))
* **online:** scroll the channel/resolved banner with the grid ([80d9c08](https://github.com/gb-redRabit/Onda/commit/80d9c08d573dc43c1bfdd0716746f0e011dcf945))
* **online:** show a localized search/resolve error, log the raw one ([48c1c86](https://github.com/gb-redRabit/Onda/commit/48c1c86c6cf00b5ce7e78cbfb07394879224d282))
* **online:** track queuing with sets and record only accepted jobs ([8961a87](https://github.com/gb-redRabit/Onda/commit/8961a87b840158be1612c167c5db381d093cbe54))
* **player:** use a distinct icon for A-B repeat (ArrowLeftRight) ([bdeab99](https://github.com/gb-redRabit/Onda/commit/bdeab993990064b42faae67e28629cefb974fa24))
* **providers:** pin DNS in openHttpStream and drop all headers cross-origin ([9bdecfc](https://github.com/gb-redRabit/Onda/commit/9bdecfc2807466d37818cd1d7e8cd70dcbbd8145))
* **subtitles:** keep JASSUB fallback font so plain .srt renders ([a52f624](https://github.com/gb-redRabit/Onda/commit/a52f62431d4150efd6a7bd773dae90a14ee55ede))
* **subtitles:** map dumped fonts back to real attachment names ([9fb996b](https://github.com/gb-redRabit/Onda/commit/9fb996b0d43bdfe888bee078c512e558ab423349))
* **subtitles:** ship JASSUB fallback font as a real asset ([bf54e09](https://github.com/gb-redRabit/Onda/commit/bf54e09d3d661ef8f2d65e770e26b9c7152c5179))
* **subtitles:** stop logging expected provider failures as warnings ([6d8d73d](https://github.com/gb-redRabit/Onda/commit/6d8d73ded9efca99c0663cdab293e19e9839625b))
* **ui:** confirm deleting a user EQ preset ([884b7cb](https://github.com/gb-redRabit/Onda/commit/884b7cb0b43faef244aebd7d38ba7cb83bfd6fd2))
* **ui:** confirm destructive actions and make the settings menu an ARIA menu ([54f8740](https://github.com/gb-redRabit/Onda/commit/54f874067dad3c5ed8d9811214b4aad7928a902a))


### Performance Improvements

* **downloads:** compute file hash in a worker thread ([3659cca](https://github.com/gb-redRabit/Onda/commit/3659ccae0b4d578863359d8d90dce5dcc41268cb))
* **downloads:** re-encode cover clips only on real codec mismatch ([ba9d92a](https://github.com/gb-redRabit/Onda/commit/ba9d92a39439cb40f7886456883efe50d86a679a))
* **media:** cache media path resolution per request ([ad03a22](https://github.com/gb-redRabit/Onda/commit/ad03a22a8f8e08fd13154dda78a506843dc518e4))
* **media:** dedupe thumbnail builds with an inflight map ([f6f789c](https://github.com/gb-redRabit/Onda/commit/f6f789c2ba8150d0e3f53f5470044acf056cac21))
* **media:** write the cover map through its JSON file, not electron-store ([ef638de](https://github.com/gb-redRabit/Onda/commit/ef638de8e5332a2e2e13170db912725e672e4edf))
* **online:** bound concurrent link resolution ([5c144b6](https://github.com/gb-redRabit/Onda/commit/5c144b640ccef5c203812c3fc006373b303e3596))
* **online:** index saved tracks and downloaded videos as sets ([2a87530](https://github.com/gb-redRabit/Onda/commit/2a87530bfb1755b12e24445e923ffc74a5fa4650))
* **online:** virtualize the channel and resolved media grids ([039cd87](https://github.com/gb-redRabit/Onda/commit/039cd8756d5523e14428c932de4efca845f856e6))
* **settings:** persist a save in one store write ([c3d6d74](https://github.com/gb-redRabit/Onda/commit/c3d6d740189551c6e0ed1b7898dd57f778c2ef0d))
* **sources:** bound concurrency of enqueue and folder listing ([7412967](https://github.com/gb-redRabit/Onda/commit/741296707898c4724451e631470753c71094b9ef))
* **sources:** cache the downloaded-items file in memory ([f51da13](https://github.com/gb-redRabit/Onda/commit/f51da13840dd719ca7560444d58ff996d8a54e9b))
* **subtitles:** bound provider timeouts so one slow service cannot stall the search ([fd4f59c](https://github.com/gb-redRabit/Onda/commit/fd4f59c57a69696cea1930a0081bf64343b5d279))

## [0.8.0](https://github.com/gb-redRabit/Onda/compare/v0.7.3...v0.8.0) (2026-10-11)


### Features

* **sources:** overhaul the sources view — view modes, streaming, multi-select and ad-blocker ([#16](https://github.com/gb-redRabit/Onda/issues/16)) ([0c014d3](https://github.com/gb-redRabit/Onda/commit/0c014d3d5902fc481c831a26b9ccda90cc7f8934))

## [0.7.3](https://github.com/gb-redRabit/Onda/compare/v0.7.2...v0.7.3) (2026-10-05)


### Bug Fixes

* **test:** retry temp cleanup in the library scan supersede spec ([57c37f0](https://github.com/gb-redRabit/Onda/commit/57c37f00b0486533111dc36addcad96adaedd8e1))

## [0.7.2](https://github.com/gb-redRabit/Onda/compare/v0.7.1...v0.7.2) (2026-10-05)


### Bug Fixes

* **e2e:** give the heavy image-viewer spec a slow() timeout ([19f185f](https://github.com/gb-redRabit/Onda/commit/19f185f9e00bdaba6dee067d6114835b63746920))
* **e2e:** skip macOS-crashing explorer context-menu spec ([4d403dc](https://github.com/gb-redRabit/Onda/commit/4d403dc9a9ea6e9d5e509da520e3d64a4010217e))

## [0.7.1](https://github.com/gb-redRabit/Onda/compare/v0.7.0...v0.7.1) (2026-10-05)


### Bug Fixes

* pass platform path guards and dependency audit in CI ([7f39b6d](https://github.com/gb-redRabit/Onda/commit/7f39b6dac116e0797d4ad229d536ab3c7fbffbfe))

## [0.7.0](https://github.com/gb-redRabit/Onda/compare/v0.6.2...v0.7.0) (2026-10-05)


### Features

* harden main process and split renderer IPC by domain ([bd21e3c](https://github.com/gb-redRabit/Onda/commit/bd21e3c3b9fbf5f72bf1f54026207ddb3555e6de))

## [0.6.2](https://github.com/gb-redRabit/Onda/compare/v0.6.1...v0.6.2) (2026-10-01)


### Bug Fixes

* **ci:** wait for the renderer's deferred settings save in settings-transfer e2e ([9399a02](https://github.com/gb-redRabit/Onda/commit/9399a02646adfffc19dfc79f1e5fbb6cc8699234))

## [0.6.1](https://github.com/gb-redRabit/Onda/compare/v0.6.0...v0.6.1) (2026-10-01)


### Bug Fixes

* **fs:** deterministic drives fallback when PowerShell is slow/unavailable ([799092a](https://github.com/gb-redRabit/Onda/commit/799092a71b6899a33f6267858d78e24c8a7026fb))

## [0.6.0](https://github.com/gb-redRabit/Onda/compare/v0.5.0...v0.6.0) (2026-10-01)


### Features

* **i18n:** localise main-process messages (splash, dialogs, dependency errors) ([61e99b5](https://github.com/gb-redRabit/Onda/commit/61e99b5ae0c8c49354466e8e7f8da45ec8a119fb))


### Bug Fixes

* **a11y:** dialog semantics + focus trap for the wizard, live toasts, menu roles ([f341d99](https://github.com/gb-redRabit/Onda/commit/f341d9942ea0ae8a268b4250679dcb98a5884686))
* apply verified external-audit findings ([f3a02bb](https://github.com/gb-redRabit/Onda/commit/f3a02bb9c5201d2cccfcd9396a05d5e0dae4340b))
* **build:** strip UTF-8 BOM from installer license files ([b8aa369](https://github.com/gb-redRabit/Onda/commit/b8aa36999a2c52d96d727f5028ca3a7d1607a7ad))
* **ci:** cross-platform explorer paths and robust e2e navigation ([24fb9a1](https://github.com/gb-redRabit/Onda/commit/24fb9a11241e5ae379bfea0836ca1267d16d949b))
* **ci:** cross-platform test paths and repo-wide Prettier formatting ([5f3db31](https://github.com/gb-redRabit/Onda/commit/5f3db312da2992b886766ef3b84a1e5f1ad2b97e))
* **ci:** skip macOS-crashing explorer-file-ops e2e (documented) ([efd48a9](https://github.com/gb-redRabit/Onda/commit/efd48a96c99ddb6b95a24b6258b05da25ed9f872))
* **ci:** stabilise flaky e2e (image-viewer scroll settle, retries) ([e59d553](https://github.com/gb-redRabit/Onda/commit/e59d5535c6c5ddef70133ead0c8c3c1ab87926f0))
* **data:** validate store reads, safe localStorage, classify disk-full ([5c45c50](https://github.com/gb-redRabit/Onda/commit/5c45c5060e6c7fea8e622dd5aff8e07e2a2f1578))
* external audit follow-up and app-wide hardening ([0b88acb](https://github.com/gb-redRabit/Onda/commit/0b88acb8a470ce4a719396a5d28da6b8865b4ca6))
* **fs:** bound filesystem calls with a timeout; use clonePlain for image export ([92864d9](https://github.com/gb-redRabit/Onda/commit/92864d9795057058c904df5d18970b6dbdfcc444))
* **quality:** bounded log write queue, real package description, responsive narrow layout ([313906f](https://github.com/gb-redRabit/Onda/commit/313906f4b002d58256813774bab674ec5282d7af))
* **security:** rate-limit expensive IPC, rotate logs, async stat, real Linux terminal ([b071e1c](https://github.com/gb-redRabit/Onda/commit/b071e1c60d10bba51913327bc089748d54fd6018))

## [0.5.0](https://github.com/gb-redRabit/Onda/compare/v0.4.3...v0.5.0) (2026-09-29)


### Features

* **deps:** missing-dependency banner and pinned binary resolver ([c5fb556](https://github.com/gb-redRabit/Onda/commit/c5fb556ae53c0778048c60c05669d114624ef685))
* **diagnostics:** factory reset, cache clear and typed settings schema ([a192c8b](https://github.com/gb-redRabit/Onda/commit/a192c8b094795aef588f659b803d28a0767f65f3))
* **home:** continue shelf, configurable sections and shared UI primitives ([ec3c14d](https://github.com/gb-redRabit/Onda/commit/ec3c14d6701247eded6dc3a5739cda7a62091a5c))
* **i18n:** enforce locale parity and drop dead keys in tests ([9afeace](https://github.com/gb-redRabit/Onda/commit/9afeacee611bb82d8ef10161ea0a22aec4644c46))
* **ipc:** generate the preload allowlist from the channel contract ([c0c9b54](https://github.com/gb-redRabit/Onda/commit/c0c9b54f6efbdd3a78b6ab22970d12ff23f3b16f))
* **online:** harden streaming and split SoundCloud from YouTube ([bfa2c79](https://github.com/gb-redRabit/Onda/commit/bfa2c79ba2bee18c183668478888e0e753d7faf5))
* **plugins:** gate activation behind a capability review ([3d1b768](https://github.com/gb-redRabit/Onda/commit/3d1b768ad4bbafd6f27c690d541fd2745ec511e4))


### Bug Fixes

* **ci:** stop a test from writing a file into the repository ([0d1faa3](https://github.com/gb-redRabit/Onda/commit/0d1faa35e3d5e0d72ce8b7834306daf3898d1312))
* **ci:** stop three policy tests from depending on where the temp dir is ([38f5ed6](https://github.com/gb-redRabit/Onda/commit/38f5ed6e0572fbb61e52f8dd32b62beda4b767cc))
* **downloads:** a cancel during host resolution is a cancel, and no .part survives it ([550dcda](https://github.com/gb-redRabit/Onda/commit/550dcda86039b2f112aabf40697292a78574273c))
* **downloads:** bound an HTTP download and close both of its file descriptors ([936e002](https://github.com/gb-redRabit/Onda/commit/936e0027a7d3a6971ae5f17837f744c1dee9ccc2))
* **explorer:** an absent path means "show drives", not "invalid path" ([3a1182a](https://github.com/gb-redRabit/Onda/commit/3a1182a42d61227fd10ed44f4b057a23456ea9aa))
* **pip:** correct bounds typing and route video PiP through its own entry ([633c2e8](https://github.com/gb-redRabit/Onda/commit/633c2e8bc8762cf0bf0cc7172dbdbfe367c1261d))
* **quality:** stop retrying a rate-limited download, repair mangled comments ([c64b16d](https://github.com/gb-redRabit/Onda/commit/c64b16d8ff123748498dbf09de7ddc543eb87301))
* **security:** close six P0 holes found in the 0.4.4 audit ([401cd20](https://github.com/gb-redRabit/Onda/commit/401cd20cf8ecb3f2e31ee9ac3f6bb846559ae83a))
* **security:** pin DNS for all outbound fetches and guard IPC senders ([03b9faa](https://github.com/gb-redRabit/Onda/commit/03b9faa5ae5ee4393f8a749c5657b2f3a859e8a4))


### Performance Improvements

* **assets:** drop 19 bundled system fonts and tighten the CSP ([4509ce6](https://github.com/gb-redRabit/Onda/commit/4509ce618ad6883ab82524445219b814ab7f4a75))
* **frontend:** stop three repaint storms and a store that only worked inside a component ([1fcf7e7](https://github.com/gb-redRabit/Onda/commit/1fcf7e724865e6e82d5c56a4cdd2c17621ade138))

## [0.4.3](https://github.com/gb-redRabit/Onda/compare/v0.4.3...v0.4.3) (2026-09-15)


### Features

* **architecture:** Phase 3 - EventBus, audioEngine class, router await, strict TS, shared constants ([49b1e39](https://github.com/gb-redRabit/Onda/commit/49b1e39a4025a62444fc7ff4dc209d4af8a51944))
* audio PiP — max top position, transparent bg, mode toggle, EQ, next track, UI polish ([fc59729](https://github.com/gb-redRabit/Onda/commit/fc59729ba3f63bbc65a5379b5d4000da7260a1c3))
* audio PiP — wide mode, canvas viz 60fps 192 bars, coverType (image/video), shuffle/repeat state ([3fdc567](https://github.com/gb-redRabit/Onda/commit/3fdc567accc1d542f59f81fed49e6ac6c048025e))
* audio PiP fixes + crossfade removal + cleanup ([0d6ed85](https://github.com/gb-redRabit/Onda/commit/0d6ed852b0ad7d70be0d8dd42a83ebd2d9a694b0))
* **audio:** rebuild audio view with free canvas layout engine ([257efa3](https://github.com/gb-redRabit/Onda/commit/257efa3a0f043c30c2b7143b381443ad5213578c))
* **deps:** self-heal broken binaries and surface a resolver report ([9182515](https://github.com/gb-redRabit/Onda/commit/9182515e184a7a00639a11dfdca929e4f2e1c3b3))
* **diagnostics:** collect recent main-process warnings ([df77200](https://github.com/gb-redRabit/Onda/commit/df77200d1bf28895046a4a6192677e069a9fdfce))
* **explorer:** complete overhaul + ImageViewer lightbox ([30df860](https://github.com/gb-redRabit/Onda/commit/30df8609c8b018df1a6ab4704c113562903b1a20))
* Phase 3b — Audio PiP medium/max modes + settings UI ([e130702](https://github.com/gb-redRabit/Onda/commit/e130702be96782b26a8075297da3ab54955577ae))
* plugin-only decorations, app cache/reset, updater toast, auth & explorer fixes ([fbe1de1](https://github.com/gb-redRabit/Onda/commit/fbe1de15ff4cbcf536d98b308775ebef748f5b3f))
* **release:** instalatory NSIS/dmg/AppImage + auto-release release-please ([315034e](https://github.com/gb-redRabit/Onda/commit/315034ee41226e87c0bb34f0774a5b3b82fa37ca))
* **sources:** download + player + icons + export/import ([391a85d](https://github.com/gb-redRabit/Onda/commit/391a85dfcf2c934c9ceb71ba52ee9a36e69dea95))
* **state:** back up the store before migrations and document persistence ([6fb6b2a](https://github.com/gb-redRabit/Onda/commit/6fb6b2a76b17053f178e530b8def7492b089b371))
* **state:** central migration registry with a schema version ([6c30ae0](https://github.com/gb-redRabit/Onda/commit/6c30ae02bc1cce1031ea9bb0fdfb797bbb492011))
* **themes:** motywy konfigurowalne — 29 zmiennych, 10 motywów wbudowanych, szkło acrylic ([5a50e5d](https://github.com/gb-redRabit/Onda/commit/5a50e5d2afd8b7b35ef3897700dbc7840b7c6f30))
* **ui:** glass radius lock, image viewer window, fx polish ([86d7ba5](https://github.com/gb-redRabit/Onda/commit/86d7ba59331a06b619de77a52cddf13fe1bc2044))
* **ui:** splash renderer-ready + acrylic lifecycle ([68f2843](https://github.com/gb-redRabit/Onda/commit/68f2843a48308e04dd9f81224ed5d2e7e81bf089))
* unified AppMenu — merged TitleBar + TopMenu with view-specific sections ([d46f725](https://github.com/gb-redRabit/Onda/commit/d46f7253be288a8b70a73b37e9e325f92f60bfd9))
* unified AppMenu, delete old TitleBar/TopMenu, fix video covers ([d34266e](https://github.com/gb-redRabit/Onda/commit/d34266ed0c05ae455a71a9f8eaf6e8aed3f3e25b))
* video PiP — maximize button, settings overlay (subs/brightness/contrast), pre-buffer toggle ([6efb0bc](https://github.com/gb-redRabit/Onda/commit/6efb0bc187360beef70c15832b496bf4ed977151))
* video PiP converted to Vue — theme & accent reactivity, pip:theme IPC ([5748b21](https://github.com/gb-redRabit/Onda/commit/5748b21bca7abe77b363d520d479e9431bb80fca))


### Bug Fixes

* AppMenu dropdown closes on mouse move to items ([b4783b6](https://github.com/gb-redRabit/Onda/commit/b4783b65b1a19e257fc3e64199cf244ad5925dd7))
* **audio:** cycle visualization mode via settings, drop fragile viz ref ([5021d4e](https://github.com/gb-redRabit/Onda/commit/5021d4edf19fcbc6b9db9f9e823b7c37ced47dfb))
* brak await na getMkvExtractPath() - czcionki z MKV nie były wyciągane ([978ebb7](https://github.com/gb-redRabit/Onda/commit/978ebb73835b3177971791e835fbd949c5cd6b80))
* **build:** ship splash.html in package, exclude dev dirs from app.asar ([8e4d130](https://github.com/gb-redRabit/Onda/commit/8e4d130e8bc3e2b0c714717193a969f5bf85c40d))
* **build:** unpack sharp native libs, publish installers only ([ac60ea0](https://github.com/gb-redRabit/Onda/commit/ac60ea0e7e6b2c4182c86a08b22f12237f2eb8aa))
* capture video frame via HTML5 canvas as fallback ([8856bf2](https://github.com/gb-redRabit/Onda/commit/8856bf2af13ed35be78db81c82956cff5a65e29f))
* **ci:** bound linux smoke test, assert window-created milestone ([529efd6](https://github.com/gb-redRabit/Onda/commit/529efd6e31a23dd2161f3e65c072ba7b3b7c1a63))
* **ci:** linux ffmpeg source, mac universal sharp, node24 actions, renderer lint ([59b71fc](https://github.com/gb-redRabit/Onda/commit/59b71fca45869b53b3eb75fe816065247c3b7db5))
* **ci:** mac universal native files, deterministic GitHub release ([78554d0](https://github.com/gb-redRabit/Onda/commit/78554d0cb877f3de0288e67f91a43bf8149c2268))
* **ci:** run ensure-release step under bash (fixes pwsh parser error on windows) ([30f4955](https://github.com/gb-redRabit/Onda/commit/30f4955efc4313b665fa97ad6a6fac2d00ba5734))
* **ci:** run linux smoke test headless (xvfb + no-sandbox) ([2865fdc](https://github.com/gb-redRabit/Onda/commit/2865fdc06af2824b307654efbdcecc67d499d970))
* cover change not reflected in library ([7a43f89](https://github.com/gb-redRabit/Onda/commit/7a43f899581fe0fc80032bcaec33a4e335291e2b))
* create + resume AudioContext within user gesture for video ([6014c59](https://github.com/gb-redRabit/Onda/commit/6014c593394a476abe8e47641d405c75f76e4cb2))
* createMediaElementSource before setting video src ([4d24f53](https://github.com/gb-redRabit/Onda/commit/4d24f53faf6f5657cf0c25d2cd82010e4874b872))
* crossfade silence, EQ bypass, preload cleanup, videoSourceNode, destroy ([64cb6e5](https://github.com/gb-redRabit/Onda/commit/64cb6e583c837ec35f7c8113d637c2f58a8f4e98))
* **deps:** allow uninstalling ffprobe, install latest yt-dlp, status bar lists only dependencies with an available update; drop pointless dynamic import of cover-cache. ([3eb2218](https://github.com/gb-redRabit/Onda/commit/3eb221839d91fc8488ae60afa8f97a411ac756d1))
* **deps:** pin managed FFmpeg to an immutable BtbN build via binaries.json ([ce58982](https://github.com/gb-redRabit/Onda/commit/ce589829fa7cbe84fb63d9c4da08ed2840034e35))
* drop createMediaElementSource for videos - play audio natively ([da86a33](https://github.com/gb-redRabit/Onda/commit/da86a33ce33db30cbe4a3fe0685801b1c4d5908d))
* electron-store ESM import - lazy init z dynamic importem ([7f0f333](https://github.com/gb-redRabit/Onda/commit/7f0f333267f25ace3a06912db614e4bfe945dd82))
* ensure IPC-safe state values in useAudioPiP (coerce primitives, slice arrays) ([9e022e2](https://github.com/gb-redRabit/Onda/commit/9e022e22b45f1d0dfc892233b596f66d16085ac7))
* ErrorBoundary brak single root element - warning Transition ([12229f3](https://github.com/gb-redRabit/Onda/commit/12229f38c35c9d33bbf1f7b4b1b54447ea852fe8))
* **explorer:** shell-icon fallback for files without thumbnails ([6b13d09](https://github.com/gb-redRabit/Onda/commit/6b13d09730a780e0ef1413658763a902f4ef9e6b))
* folder type ratio - require &gt;= 70% dominance for pure type ([5c1219a](https://github.com/gb-redRabit/Onda/commit/5c1219a1e1fe0d49a4536ccdbe7972c66b7945cc))
* height chain - main flex-col + ErrorBoundary flex-1 zamiast h-full ([af2977d](https://github.com/gb-redRabit/Onda/commit/af2977d54f6f71e9b8076d0a32eaf6b1beffef12))
* **ipc:** reply to blocked sendSync events and log window load failures ([6382169](https://github.com/gb-redRabit/Onda/commit/6382169b7eba1011f02e72d9b53c0f4480cdce58))
* **musicbrainz:** use typed preload wrappers for tag and cover writes ([ed76834](https://github.com/gb-redRabit/Onda/commit/ed768344a6e0f086d4db5b871458b914dde152e9))
* mute toggle + ui redesign ([8a1f2b2](https://github.com/gb-redRabit/Onda/commit/8a1f2b229e06053bfd0cf01fb803e44a0699d6c9))
* **online:** load channel avatars and banners through main proxy ([48fa8dc](https://github.com/gb-redRabit/Onda/commit/48fa8dc8e5c5787e49938d92320c305894d61627))
* PiP — timeUpdate propagates all fields, buttons work in minimal, cover/EQ fix ([b7d82c4](https://github.com/gb-redRabit/Onda/commit/b7d82c40c0b7c8df5c37f37fc9850fa9e7602e45))
* player shortcuts, playback optimizations and audio visuals ([8823e15](https://github.com/gb-redRabit/Onda/commit/8823e15590956eb7fca9743335cfb7833bcfdd98))
* pre-extract and cache video frame during scan ([4c4d199](https://github.com/gb-redRabit/Onda/commit/4c4d1990d5ccd40f3756e50b60c99f36d162e56a))
* **release:** remove invalid package-name input for v4 ([867f866](https://github.com/gb-redRabit/Onda/commit/867f8662f0e30b1da79fd734e96eb2163cc61f52))
* replace requestIdleCallback with immediate cover loading ([ad38b55](https://github.com/gb-redRabit/Onda/commit/ad38b55279999182d5267ac11ebc4de03a805d5b))
* resume AudioContext when connecting video element ([e313385](https://github.com/gb-redRabit/Onda/commit/e31338534e0d00c51dd459eae8b6db66cc4f5299))
* **security:** enforce plugin permissions and lock down the plugin worker ([bd0ccdb](https://github.com/gb-redRabit/Onda/commit/bd0ccdbd99efe8263ee04f47e118ad1d2da92816))
* **security:** redact secrets from log lines ([036272d](https://github.com/gb-redRabit/Onda/commit/036272d822414ed99df1285d955b2d7c2297898b))
* **settings:** avoid empty i18n key in section header ([df33165](https://github.com/gb-redRabit/Onda/commit/df33165415b4ff0af75ca2a06d05f6e25bd55d52))
* **stability:** Faza 1 - poprawki stabilności (8 zmian) ([74f5e7b](https://github.com/gb-redRabit/Onda/commit/74f5e7bd8c112ad86e07d8a0633b39f9e96c9488))
* **test:** platform-aware path handling for IPC guards and media server ([ee51887](https://github.com/gb-redRabit/Onda/commit/ee51887743db9fdff358dff7751fdf8d0b2b3812))
* **test:** use a writable platform-aware parent for extra-root tests ([ec6b370](https://github.com/gb-redRabit/Onda/commit/ec6b3706f0f84ced76be42fd3a9835a43f713438))
* three-tier video cover loading (IPC, canvas, video element) ([e69389b](https://github.com/gb-redRabit/Onda/commit/e69389b8a235c8951c4cf1aceeffb4a01082a27d))
* transcode unsupported audio codecs (AC3/DTS) for video playback ([b492302](https://github.com/gb-redRabit/Onda/commit/b492302aa62e9897bd189c9dc4e6a8b7291049a6))
* **ui:** correct library tab from downloads; drop status-bar bitrate and progress ([21c0164](https://github.com/gb-redRabit/Onda/commit/21c016465a2108420b66f909469c7c4535e68755))
* video covers, library refresh and status bar polish ([c592a35](https://github.com/gb-redRabit/Onda/commit/c592a352902bf6c4baa19a1ab980d3d5f6326359))
* VideoCard renders first frame via &lt;video&gt; element immediately ([3be5402](https://github.com/gb-redRabit/Onda/commit/3be5402b95c6d984fe4c0bb2010bfcd35cf2ce8a))
* volume distortion, video covers, scan ratio ([a765b32](https://github.com/gb-redRabit/Onda/commit/a765b3212b24d81bce991068e63a4f69f6afeaa0))


### Performance Improvements

* fast chunk-first transcoding for unsupported audio codecs ([212bc76](https://github.com/gb-redRabit/Onda/commit/212bc76e2e14bd19e72a6c9214bdc208692ceaf5))
* **library:** plain-JSON library store (atomic writes + debounce), batched fileMissing/duration IPC, virtualized explorer and playlist views, lighter app search and overview. ([3eb2218](https://github.com/gb-redRabit/Onda/commit/3eb221839d91fc8488ae60afa8f97a411ac756d1))
* **performance:** Faza 2 - poprawki wydajności (7 zmian) ([65ff115](https://github.com/gb-redRabit/Onda/commit/65ff115c83b8e4d3d7994e5e310f6c43a6878b99))


### Miscellaneous Chores

* **ipc:** add channel inventory generator ([a7fce72](https://github.com/gb-redRabit/Onda/commit/a7fce72e4817ba7633542b451bbd59f8df5e9dc9))
* **lint:** allow implicit return types in Node tooling scripts ([f689126](https://github.com/gb-redRabit/Onda/commit/f689126e6ce7b83cfa14efa2962fe02bf07f2d5a))
* **quality:** add empty-catch check + i18n key parity test ([778c0b4](https://github.com/gb-redRabit/Onda/commit/778c0b4c8d30fdcb561db22d5db22dc6383dac10))
* **quality:** replace console calls with logger and drop ts-ignore suppressions ([1141504](https://github.com/gb-redRabit/Onda/commit/1141504ae0170996654a951e7cbdcc28372a3931))
* release 0.4.2 ([27aa754](https://github.com/gb-redRabit/Onda/commit/27aa7549383d540836a538349061c72d9751e719))


### Code Refactoring

* **audio:** extract audio-engine helpers (listeners, normalization, cleanup) ([947cc26](https://github.com/gb-redRabit/Onda/commit/947cc262b21a842dcdf4ac29bb8a36c2a826521f))
* **audio:** extract compact, tall and minimal audio-controls variants ([19279e4](https://github.com/gb-redRabit/Onda/commit/19279e46030ed5cbb1a57a0d409eedeb04a88384))
* **audio:** extract decoration options builder into util ([38d7eb8](https://github.com/gb-redRabit/Onda/commit/38d7eb8fec6db20ca65785d70f4870424ea291b9))
* **audio:** extract drag geometry helpers into util ([6d6dbfe](https://github.com/gb-redRabit/Onda/commit/6d6dbfeb64507365293ebb15526ffb0e9dbee26c))
* **audio:** extract element drag logic into composable ([eba91c8](https://github.com/gb-redRabit/Onda/commit/eba91c80749c51cde40f296e312807b95c3c5129))
* **audio:** extract element style calculation into util ([8501457](https://github.com/gb-redRabit/Onda/commit/8501457ae4bd4cbdc6162c4939fd7902cee76811))
* **audio:** extract immersive mode (HUD, fullscreen, shortcuts) into composable ([6d62e11](https://github.com/gb-redRabit/Onda/commit/6d62e1173f2eaff7113fb378028a40a3986c50d1))
* **audio:** extract layout editor element style into util ([bdc48a1](https://github.com/gb-redRabit/Onda/commit/bdc48a120b2ff97aa364bea633bd92ecb29b075f))
* **audio:** extract the canvas elements and HUD toolbar ([c28610e](https://github.com/gb-redRabit/Onda/commit/c28610ebec459500c681862ab3ba5cfacbb5e80e))
* **audio:** extract wide audio-controls variant ([5f116e3](https://github.com/gb-redRabit/Onda/commit/5f116e30894148650b3c910f16403a50dabe2a27))
* **constants:** split equalizer presets into constants/audio module ([ff1068f](https://github.com/gb-redRabit/Onda/commit/ff1068fda24d424edbf4e3e550dc0b849189d374))
* **cover-cache:** extract store-key crypto helpers into module ([5779508](https://github.com/gb-redRabit/Onda/commit/57795080ab3eaf9e9dd6aad16b6f3b45715975ec))
* dynamic settings tabs and split theme sections ([bfe8f03](https://github.com/gb-redRabit/Onda/commit/bfe8f03103f350fe5331bb4aa62f7d27d5d6d1b0))
* extract audio-layout, endpoint, download-config and musicbrainz helpers ([192e990](https://github.com/gb-redRabit/Onda/commit/192e99097062a4a99a16146a3017c88df81e6350))
* extract download args/snapshot and source-editor helpers ([52669b1](https://github.com/gb-redRabit/Onda/commit/52669b1ce8f6b76d5930fe92d5b69b3def7f6387))
* extract download config form composable ([8a84243](https://github.com/gb-redRabit/Onda/commit/8a84243605d7d41e78a32696db99d105d43f2587))
* extract download profiles card from settings ([dd49914](https://github.com/gb-redRabit/Onda/commit/dd499144381cf7c5b0ca5ddeb056974ca80d6e15))
* extract download row, library toolbar, sources content and layout position tab ([bbf157e](https://github.com/gb-redRabit/Onda/commit/bbf157ed740902c0fe26558f489b6721b06a03f1))
* extract download toolbar component ([a3bceb9](https://github.com/gb-redRabit/Onda/commit/a3bceb9088e57c5cddd5e8deace3cc14fcac9a3e))
* extract downloads and audio view helpers ([5de7e09](https://github.com/gb-redRabit/Onda/commit/5de7e0903907f764a70f3a75b389847369ab2896))
* extract explorer windows and soundcloud stream-cache helpers ([46300c0](https://github.com/gb-redRabit/Onda/commit/46300c03cda30c148d11b5eeb36ecc9551463151))
* extract explorer, audio and video helpers from stores/composables ([96ccd84](https://github.com/gb-redRabit/Onda/commit/96ccd840c431240a7f5e4b5be33f97716de7bbc3))
* extract library tracks bulk bar ([0cfa911](https://github.com/gb-redRabit/Onda/commit/0cfa911b42e8656667cc8f0ab2ebab7a84c73edf))
* extract library tracks empty state ([15dd269](https://github.com/gb-redRabit/Onda/commit/15dd2696dc37cc137a9b62a7fe162de75f8b024a))
* extract mini player bar ([5db40d8](https://github.com/gb-redRabit/Onda/commit/5db40d8855dcf6c68a4bdea1ac6a5efc143c800a))
* extract musicbrainz lookup and subscribe prefs composables ([1b0b195](https://github.com/gb-redRabit/Onda/commit/1b0b1955a45d1897d367e4732e37582180e9bbd8))
* extract pure helpers from sources, library and audio views ([e5886b3](https://github.com/gb-redRabit/Onda/commit/e5886b37527513d8cbecd147cee1629c3e5dd195))
* extract pure helpers from views, stores and dialogs ([68b3299](https://github.com/gb-redRabit/Onda/commit/68b32996e9107aa6d9cf2e90e0dc3d0c02769a5a))
* extract soundcloud fallbacks and splash controller ([537e63f](https://github.com/gb-redRabit/Onda/commit/537e63f329af2c56f11aa58dd329cfb331078bd0))
* extract soundcloud stream/error and visualizer helpers ([081a460](https://github.com/gb-redRabit/Onda/commit/081a460927df25d95c8deea142792cf4199c5e1f))
* extract source-editor, sources and library header sections ([915060a](https://github.com/gb-redRabit/Onda/commit/915060a96685600f8305bba83df53ea1ea03e99d))
* extract subscribe prefs form state and profile mapping ([c042508](https://github.com/gb-redRabit/Onda/commit/c042508c0fd5e6a94f7aa5efbcb313d1533ce175))
* extract subscribe-summary and download-preview components ([0f5bdc7](https://github.com/gb-redRabit/Onda/commit/0f5bdc7ad79f2d38439cd547dae86cfe6cf7d5f5))
* extract window-icon, child-window and tray from main ([f1a1a4c](https://github.com/gb-redRabit/Onda/commit/f1a1a4c7a65d3546e45313d9c5a608bfb8e1f9fd))
* extract youtube stream cache and image viewer window ([a1a2314](https://github.com/gb-redRabit/Onda/commit/a1a23144665b3d26083c17e0fa808fcd491f2c8d))
* **fs:** extract file-properties walk into own module ([e1e64ce](https://github.com/gb-redRabit/Onda/commit/e1e64ce48cb5eb89a72cc224d7884acaf35fc04e))
* **ipc:** single-source contract with generated allowlist and shared OndaAPI ([c80ff29](https://github.com/gb-redRabit/Onda/commit/c80ff2932aa1c885fa6d73772bfbf199d6d415c0))
* **library:** clone persistence payloads with a typed helper ([309952d](https://github.com/gb-redRabit/Onda/commit/309952ddcc716413aee3b3225c0949be90dd8b2d))
* **library:** extract DirNode child-meta computation into util ([3ae9fd9](https://github.com/gb-redRabit/Onda/commit/3ae9fd97b8180f0b109425f03f8583f49c6ff66b))
* **library:** extract tab definitions into util ([1327f86](https://github.com/gb-redRabit/Onda/commit/1327f86a2317619767487d4f913abc9cdeb17b9c))
* **library:** move the tab bar into LibraryTabBar ([35e3d4d](https://github.com/gb-redRabit/Onda/commit/35e3d4d0d023c4c3f8ef3f57a136c6be4a4a3774))
* **library:** narrow MusicBrainz event detail instead of casting ([66c8c22](https://github.com/gb-redRabit/Onda/commit/66c8c2245a7ac5a052df5852024b1d3b15c2c765))
* **media-server:** extract stream proxy into own module ([68fa5a8](https://github.com/gb-redRabit/Onda/commit/68fa5a81ac13fd761c005215ba095164d2c114ce))
* move menu defs to utils, split AppSearch and Sidebar ([fe30d17](https://github.com/gb-redRabit/Onda/commit/fe30d170ff124bb4f30663f80b744ee96c541df7))
* **musicbrainz:** extract batch tagging into useMusicBrainzBatch composable ([09c7b01](https://github.com/gb-redRabit/Onda/commit/09c7b01d4ba98e91fce290b4ee0b0b1251632f7b))
* **musicbrainz:** extract cover fetch/data-url helpers ([e25a8be](https://github.com/gb-redRabit/Onda/commit/e25a8be4d1c5ef5ef021457b0afad064b5ebffc6))
* **musicbrainz:** type emit payload and preview rows without casts ([ea62eb3](https://github.com/gb-redRabit/Onda/commit/ea62eb348eae9d2e7492f5b0d2f79b8b334ca14c))
* **musicbrainz:** type genres and score on the shared release model ([29473b5](https://github.com/gb-redRabit/Onda/commit/29473b5dfc66f52f0e5b785db6015a6bbf9ac781))
* **musicbrainz:** type the scored release response instead of double-casting ([c0f0f7b](https://github.com/gb-redRabit/Onda/commit/c0f0f7bbce45680ff45242badb5c4109e17a7bd6))
* **online:** extract batch file-pick and result message into util ([625cc2e](https://github.com/gb-redRabit/Onda/commit/625cc2ea1b8bf022942fbc9d2a58e5a8f2301f28))
* **online:** extract batch panel state/actions into composable ([d564f55](https://github.com/gb-redRabit/Onda/commit/d564f55ad6a191c57a1bad83e9efef7a075b7af7))
* **online:** extract channel job builder ([c720efa](https://github.com/gb-redRabit/Onda/commit/c720efa8a3beeed321827ca599d8cce9b48b6abc))
* **online:** extract channel state/actions into module ([814cbed](https://github.com/gb-redRabit/Onda/commit/814cbedec49a8dc98de9faaa731cbcc7f440a961))
* **online:** extract channel-prefix URL helper ([6f1779e](https://github.com/gb-redRabit/Onda/commit/6f1779edc84ba4c2f937455368943dec4ab32f1b))
* **online:** extract config-dialog derived values into util ([ede7704](https://github.com/gb-redRabit/Onda/commit/ede7704db0f450bb33c9a962cbae5b0fc1b498cb))
* **online:** extract config-dialog extra payload builder into util ([cab070d](https://github.com/gb-redRabit/Onda/commit/cab070dc686d45b7950a9c5731d50846738d3bf3))
* **online:** extract dialog state and escape handler into composable ([7d916cb](https://github.com/gb-redRabit/Onda/commit/7d916cb4e741451d47f9e209d8e6eae60385238a))
* **online:** extract download-task mapper into own module ([b587272](https://github.com/gb-redRabit/Onda/commit/b5872727145f8dccb02a154abe55f2d69dfa5500))
* **online:** extract downloads list/job submission into module ([df74ab2](https://github.com/gb-redRabit/Onda/commit/df74ab2cd84cf3f4294137cd0c59482058e533a2))
* **online:** extract full-playlist resolver into own module ([141e3a8](https://github.com/gb-redRabit/Onda/commit/141e3a8fd1d08dc2092a51028524889ac0bbc6e0))
* **online:** extract item download-state resolver into util ([0d8f647](https://github.com/gb-redRabit/Onda/commit/0d8f6472c269f0926ee5f4f284ff56d1f721ebef))
* **online:** extract platform link resolver into util ([1d31e84](https://github.com/gb-redRabit/Onda/commit/1d31e84112c1568fecbf99e9552d446184a49339))
* **online:** extract resolved selection and queueing actions into composable ([50a0444](https://github.com/gb-redRabit/Onda/commit/50a044471121c77aefaef2e8d14ae5082a434d49))
* **online:** extract resolved-playlist helpers ([00700da](https://github.com/gb-redRabit/Onda/commit/00700daf7c2c367e84b5238d16acd38b8196c254))
* **online:** extract resolved-playlist loaders into module ([69ae0e1](https://github.com/gb-redRabit/Onda/commit/69ae0e1ddb45a48e1932c168e1470506d73f5362))
* **online:** extract saved-playlist action into composable ([9e2bf3a](https://github.com/gb-redRabit/Onda/commit/9e2bf3a81fa99f433c2dc749abcc946e86a9bf37))
* **online:** extract saved-playlist id helper ([417b0ec](https://github.com/gb-redRabit/Onda/commit/417b0ec2843bbc5b9b3a42ed24c7456aef165d89))
* **online:** extract saved-playlist sync/play into module ([e6ff1d0](https://github.com/gb-redRabit/Onda/commit/e6ff1d01a05a9a491d6ffcb1326aba8aff0ed45f))
* **online:** extract search action into composable ([6674579](https://github.com/gb-redRabit/Onda/commit/6674579244e117b9b785a618b57bf2b20d7be6f6))
* **online:** extract search state/actions into module ([56a4b07](https://github.com/gb-redRabit/Onda/commit/56a4b07a59518ccc6d339a63ee65ab4dedcb2e35))
* **online:** extract stream playback actions into module ([53bffac](https://github.com/gb-redRabit/Onda/commit/53bffac767d73b02a7efea5877d587e563ba7424))
* **online:** extract stream prefetcher into own module ([5c48f02](https://github.com/gb-redRabit/Onda/commit/5c48f02d3da713ac8857d7f446b4e5582bb67231))
* **online:** extract subscriptions collection into module ([d607ef1](https://github.com/gb-redRabit/Onda/commit/d607ef1273dfeec5157ad9f80b732030ae3e17da))
* **online:** extract subscriptions section state/actions into composable ([0ecc462](https://github.com/gb-redRabit/Onda/commit/0ecc462d7c3c3d6dd044440de38be959eed464c3))
* **online:** extract view setup (avatar cache, escape listener, clipboard) into composable ([cf2e0d8](https://github.com/gb-redRabit/Onda/commit/cf2e0d889a18ac97c9de5db7f385f178217638e4))
* **online:** move download queue actions into downloads module ([9327ace](https://github.com/gb-redRabit/Onda/commit/9327acefd3637089362515723880df4402300e19))
* **online:** move download status lookups into downloads module ([5910f2f](https://github.com/gb-redRabit/Onda/commit/5910f2f57fbf37e0481ce194473e695b09f06b02))
* **online:** move queue-confirm, toast and unfollow actions into composables ([063bc88](https://github.com/gb-redRabit/Onda/commit/063bc88402dd1f69e33d1dd61eb9e27c6064057c))
* **online:** move resolve/submit actions into search composable ([21c0ec8](https://github.com/gb-redRabit/Onda/commit/21c0ec8bcfc9bda9226c626a59777920b6b382b6))
* **pip-audio:** extract card and bar-h layouts into components ([8e43bf9](https://github.com/gb-redRabit/Onda/commit/8e43bf90dcd7c5f2609d8117689a5782c85bcc15))
* **pip-audio:** extract shared class constants into pipTheme module ([4318328](https://github.com/gb-redRabit/Onda/commit/43183281ce9e1ac99222ca7c3e1be349333dc638))
* **pip-audio:** extract vertical layout into PipStackLayout ([699bebd](https://github.com/gb-redRabit/Onda/commit/699bebd088614d87af164ee22fd7eab117f4eefb))
* **pip-audio:** move root/peek class logic into pipTheme ([65150a3](https://github.com/gb-redRabit/Onda/commit/65150a3c9fe88748116530d5f656db76b10f559a))
* **pip:** dedupe peek/unpeek into a shared setPeeked helper ([38d62bb](https://github.com/gb-redRabit/Onda/commit/38d62bb3142dbd6a6dc62ce047dbd5a6eb899ffe))
* **pip:** extract default layout elements and preview state ([d5cd93d](https://github.com/gb-redRabit/Onda/commit/d5cd93d426b0481d43dccc3f6cb9147219583b7a))
* **pip:** extract the audio PiP peek state machine ([842eb99](https://github.com/gb-redRabit/Onda/commit/842eb99a57da0ce5bf1dbdf719b0c190bea99d8d))
* **player-cover:** use the typed duration batch API ([4082f53](https://github.com/gb-redRabit/Onda/commit/4082f5379d5a1d86d5953f6f796a5fb128fc785a))
* **player:** extract speed menu into PlayerSpeedMenu component ([deaff7d](https://github.com/gb-redRabit/Onda/commit/deaff7d1fa6dcb155af5383af9f87cba367bc5c5))
* **plugins:** dedupe record-key removal in terminatePlugin ([bb66545](https://github.com/gb-redRabit/Onda/commit/bb66545797dc4a07f20a08c30c6053eac4e54b60))
* **plugins:** extract derive/compute helpers into util ([9e7bb56](https://github.com/gb-redRabit/Onda/commit/9e7bb56e71ae13eabcaa040b598b0ce5b1027223))
* **quality:** log best-effort IPC failures with context ([84030f3](https://github.com/gb-redRabit/Onda/commit/84030f352466a40906002f6e2f0067ae7c7885f8))
* **settings:** extract appearance migration into module ([13d4b67](https://github.com/gb-redRabit/Onda/commit/13d4b674d68526a39fdfa51a7ab9a493b927f02e))
* **settings:** extract section/tab navigation into composable ([0fc63d1](https://github.com/gb-redRabit/Onda/commit/0fc63d1dc896d57a55e90333a5e9258f447a1b45))
* **soundcloud:** extract search offset clamp into util ([c659e69](https://github.com/gb-redRabit/Onda/commit/c659e698c86de32e14266564b6e0dc848ebc799d))
* **soundcloud:** extract track resolve mapper into module ([e7f5cad](https://github.com/gb-redRabit/Onda/commit/e7f5cad6d9e712ce4635f7ed2b57e13d1996123a))
* **sources:** extract endpoint-name and URL helpers into util ([15c3aaf](https://github.com/gb-redRabit/Onda/commit/15c3aafee88b28a233b9bacc4b2ac5be52435832))
* **sources:** extract navigation pass-context helpers into util ([ab042d3](https://github.com/gb-redRabit/Onda/commit/ab042d3f6abd14d77db872b0e37149d8caa0911f))
* **sources:** extract the sidebar and the transient toast ([5726ee4](https://github.com/gb-redRabit/Onda/commit/5726ee4f145d799cd30aac8c5af533062d84cc1c))
* split audio layout editor right panel ([fccc8dc](https://github.com/gb-redRabit/Onda/commit/fccc8dc7b4d0197de9dfa0a8ac309cb1ed93a9c1))
* split constants, StatusBar and App IPC wiring ([bf91bbb](https://github.com/gb-redRabit/Onda/commit/bf91bbb56f1acb1096605dc189ea0296a23afd6e))
* split download dialog format and cover sections ([823d252](https://github.com/gb-redRabit/Onda/commit/823d2526d3168c1882e98e9c8c66206ee6206f3c))
* split download dialog sections, endpoint pass-keys/table; add channel loader ([2aafac3](https://github.com/gb-redRabit/Onda/commit/2aafac341f8c272f69f833e9120b547d507e5517))
* split downloads view into row-actions, filters and meta components ([e215c3b](https://github.com/gb-redRabit/Onda/commit/e215c3b9257e7f354c47555e25994f8cc9c950cc))
* split ipc types and extract state factories from stores ([48dfeb6](https://github.com/gb-redRabit/Onda/commit/48dfeb68b8ff2960979316941bee2e270c9ecac6))
* split musicbrainz lookup and audio-controls micro variant ([3d1673d](https://github.com/gb-redRabit/Onda/commit/3d1673d2b3245bdf7cd1f939701a826883bc9855))
* split online channel header and infinite scroll ([19ae30f](https://github.com/gb-redRabit/Onda/commit/19ae30f7b8e9d94e88c709c7e094b40284aaae71))
* split online media card and dir node ([b615380](https://github.com/gb-redRabit/Onda/commit/b61538071eeb76781d05f0b80bc793876b0e477c))
* split online view and app menu sections ([8e14713](https://github.com/gb-redRabit/Onda/commit/8e14713459ce5e42cf03afcd9f2ea96ac96c5142))
* split online, webcast, sources and musicbrainz views into panels ([395bfaf](https://github.com/gb-redRabit/Onda/commit/395bfaf28861df760ab62448a7981a3f3ea62f38))
* split plugin store, settings persistence and context-menu defs ([2c69429](https://github.com/gb-redRabit/Onda/commit/2c69429d27645a94b151c2b59c7d5227ff6ca27b))
* split subscribe dialog into section components ([75eedd3](https://github.com/gb-redRabit/Onda/commit/75eedd3523f90ca65868d47aae5d099b01441cf1))
* split subscribe profile and cover sections ([279ab60](https://github.com/gb-redRabit/Onda/commit/279ab60302cfd119f84a2d2e7ac4616362a74a04))
* split youtube auth session and cover cache store ([e3bc285](https://github.com/gb-redRabit/Onda/commit/e3bc2851f9c065be7d772752f10298cdb2c463ad))
* split youtube stream, soundcloud fallback and audio engine helpers ([c337cf9](https://github.com/gb-redRabit/Onda/commit/c337cf95622416b87b9a983adbfc4a6cf684a30c))
* **theme:** extract color-token groups into shared util ([48ec735](https://github.com/gb-redRabit/Onda/commit/48ec735bbfd348c70092b159a9d06d0c0a4d915a))
* **types:** drop six redundant as-unknown-as casts ([fe14be7](https://github.com/gb-redRabit/Onda/commit/fe14be74e4577eb951cba0b29ec315e0ee0daf20))
* **types:** use typed preload wrappers for licenses and MB covers ([b811476](https://github.com/gb-redRabit/Onda/commit/b811476294ebcfdacf3659409691fa5019eb354b))
* **visualizer:** extract analyser buffers into util ([dd5c5d1](https://github.com/gb-redRabit/Onda/commit/dd5c5d1f3a5612480b9a089dd03036474ae021c3))
* **visualizer:** extract frequency binning + scratch into util ([419e8ba](https://github.com/gb-redRabit/Onda/commit/419e8bae0f32520237c13c10d496466d7a864fcf))
* **visualizer:** extract gradient caches into util ([b80ba12](https://github.com/gb-redRabit/Onda/commit/b80ba128c07658e5e972f05050f351fb2d139298))
* **visualizer:** extract radial and circle draw helpers ([e0a43b4](https://github.com/gb-redRabit/Onda/commit/e0a43b402a0a5dbb6ed81baf5ee1c7e17b147b54))
* **visualizer:** extract viz config cache into composable ([e8fe913](https://github.com/gb-redRabit/Onda/commit/e8fe9133fef79187627247fb5801dce22539e4d3))
* **visualizer:** move bars/spectrum/wave/rings draw into shared module ([4368a15](https://github.com/gb-redRabit/Onda/commit/4368a15f2d9ac6d3a5269b15a55c62624a94ef13))
* **window-ipc:** replace double casts with a named bounds type ([57576c2](https://github.com/gb-redRabit/Onda/commit/57576c284af2296a40af3c5a18ad136a2dd2fd1e))
* **youtube-auth:** extract auth settings accessors into own module ([4e81fe4](https://github.com/gb-redRabit/Onda/commit/4e81fe4f802eedd3dc9c892997d360b075bbff0b))
* **youtube-auth:** extract cookie/session helpers ([af5c1a8](https://github.com/gb-redRabit/Onda/commit/af5c1a80ee9d6aaaa277ac2b181ecf1f259aaf48))
* **youtube:** extract yt-dlp fetch helpers into module ([1e120aa](https://github.com/gb-redRabit/Onda/commit/1e120aa1391a5f346abd041bf0f4dc01ddd42568))


### Tests

* **e2e:** add Playwright Electron smoke suite ([057b6bd](https://github.com/gb-redRabit/Onda/commit/057b6bd6c392499f429d27bedbb431882a87a11c))
* **e2e:** cover audio PiP show and hide ([da48e19](https://github.com/gb-redRabit/Onda/commit/da48e19ad1552ecc6b1e4f515d8bbbd8593d8926))
* **e2e:** cover library scan and WAV playback ([aac2580](https://github.com/gb-redRabit/Onda/commit/aac25808efee00b454e87dd988803a2886467bd7))
* **e2e:** cover online search and the download queue with fixtures ([78042f2](https://github.com/gb-redRabit/Onda/commit/78042f2afccf3b5acbfdf4f2c3672c58e0dca245))
* **e2e:** migrate a legacy hostname-keyed profile at boot ([54c54d6](https://github.com/gb-redRabit/Onda/commit/54c54d6cda58d411ebf6efd2ae2b58740d7aeb3d))
* **ipc:** assert contract and ipcMain.handle match in both directions ([d1a96ad](https://github.com/gb-redRabit/Onda/commit/d1a96adc3609d238132449433f622cead3cf5bb2))
* **ipc:** assert renderer invoke channels are allowlisted in preload ([3db2671](https://github.com/gb-redRabit/Onda/commit/3db267189f47a11d5b015e4559a3cc73b82d54d6))
* **security:** exercise media-server path guards negatively ([f74c94c](https://github.com/gb-redRabit/Onda/commit/f74c94c36c3dbe653d3cd79d9f0196babcf68f81))
* **security:** use an existing symlink target on macOS ([9040026](https://github.com/gb-redRabit/Onda/commit/90400261dee9fa8168196d48b0fceeee843e3636))


### Continuous Integration

* **e2e:** annotate Playwright failures and upload reports ([3f79a24](https://github.com/gb-redRabit/Onda/commit/3f79a24394400d75af43b45edec9a093f885fec0))

## [0.4.2](https://github.com/gb-redRabit/Onda/compare/v0.4.2...v0.4.2) (2026-09-12)


### Features

* **architecture:** Phase 3 - EventBus, audioEngine class, router await, strict TS, shared constants ([49b1e39](https://github.com/gb-redRabit/Onda/commit/49b1e39a4025a62444fc7ff4dc209d4af8a51944))
* audio PiP — max top position, transparent bg, mode toggle, EQ, next track, UI polish ([fc59729](https://github.com/gb-redRabit/Onda/commit/fc59729ba3f63bbc65a5379b5d4000da7260a1c3))
* audio PiP — wide mode, canvas viz 60fps 192 bars, coverType (image/video), shuffle/repeat state ([3fdc567](https://github.com/gb-redRabit/Onda/commit/3fdc567accc1d542f59f81fed49e6ac6c048025e))
* audio PiP fixes + crossfade removal + cleanup ([0d6ed85](https://github.com/gb-redRabit/Onda/commit/0d6ed852b0ad7d70be0d8dd42a83ebd2d9a694b0))
* **audio:** rebuild audio view with free canvas layout engine ([257efa3](https://github.com/gb-redRabit/Onda/commit/257efa3a0f043c30c2b7143b381443ad5213578c))
* **explorer:** complete overhaul + ImageViewer lightbox ([30df860](https://github.com/gb-redRabit/Onda/commit/30df8609c8b018df1a6ab4704c113562903b1a20))
* Phase 3b — Audio PiP medium/max modes + settings UI ([e130702](https://github.com/gb-redRabit/Onda/commit/e130702be96782b26a8075297da3ab54955577ae))
* **release:** instalatory NSIS/dmg/AppImage + auto-release release-please ([315034e](https://github.com/gb-redRabit/Onda/commit/315034ee41226e87c0bb34f0774a5b3b82fa37ca))
* **sources:** download + player + icons + export/import ([391a85d](https://github.com/gb-redRabit/Onda/commit/391a85dfcf2c934c9ceb71ba52ee9a36e69dea95))
* **themes:** motywy konfigurowalne — 29 zmiennych, 10 motywów wbudowanych, szkło acrylic ([5a50e5d](https://github.com/gb-redRabit/Onda/commit/5a50e5d2afd8b7b35ef3897700dbc7840b7c6f30))
* **ui:** glass radius lock, image viewer window, fx polish ([86d7ba5](https://github.com/gb-redRabit/Onda/commit/86d7ba59331a06b619de77a52cddf13fe1bc2044))
* **ui:** splash renderer-ready + acrylic lifecycle ([68f2843](https://github.com/gb-redRabit/Onda/commit/68f2843a48308e04dd9f81224ed5d2e7e81bf089))
* unified AppMenu — merged TitleBar + TopMenu with view-specific sections ([d46f725](https://github.com/gb-redRabit/Onda/commit/d46f7253be288a8b70a73b37e9e325f92f60bfd9))
* unified AppMenu, delete old TitleBar/TopMenu, fix video covers ([d34266e](https://github.com/gb-redRabit/Onda/commit/d34266ed0c05ae455a71a9f8eaf6e8aed3f3e25b))
* video PiP — maximize button, settings overlay (subs/brightness/contrast), pre-buffer toggle ([6efb0bc](https://github.com/gb-redRabit/Onda/commit/6efb0bc187360beef70c15832b496bf4ed977151))
* video PiP converted to Vue — theme & accent reactivity, pip:theme IPC ([5748b21](https://github.com/gb-redRabit/Onda/commit/5748b21bca7abe77b363d520d479e9431bb80fca))


### Bug Fixes

* AppMenu dropdown closes on mouse move to items ([b4783b6](https://github.com/gb-redRabit/Onda/commit/b4783b65b1a19e257fc3e64199cf244ad5925dd7))
* brak await na getMkvExtractPath() - czcionki z MKV nie były wyciągane ([978ebb7](https://github.com/gb-redRabit/Onda/commit/978ebb73835b3177971791e835fbd949c5cd6b80))
* **build:** ship splash.html in package, exclude dev dirs from app.asar ([8e4d130](https://github.com/gb-redRabit/Onda/commit/8e4d130e8bc3e2b0c714717193a969f5bf85c40d))
* **build:** unpack sharp native libs, publish installers only ([ac60ea0](https://github.com/gb-redRabit/Onda/commit/ac60ea0e7e6b2c4182c86a08b22f12237f2eb8aa))
* capture video frame via HTML5 canvas as fallback ([8856bf2](https://github.com/gb-redRabit/Onda/commit/8856bf2af13ed35be78db81c82956cff5a65e29f))
* **ci:** bound linux smoke test, assert window-created milestone ([529efd6](https://github.com/gb-redRabit/Onda/commit/529efd6e31a23dd2161f3e65c072ba7b3b7c1a63))
* **ci:** linux ffmpeg source, mac universal sharp, node24 actions, renderer lint ([59b71fc](https://github.com/gb-redRabit/Onda/commit/59b71fca45869b53b3eb75fe816065247c3b7db5))
* **ci:** mac universal native files, deterministic GitHub release ([78554d0](https://github.com/gb-redRabit/Onda/commit/78554d0cb877f3de0288e67f91a43bf8149c2268))
* **ci:** run ensure-release step under bash (fixes pwsh parser error on windows) ([30f4955](https://github.com/gb-redRabit/Onda/commit/30f4955efc4313b665fa97ad6a6fac2d00ba5734))
* **ci:** run linux smoke test headless (xvfb + no-sandbox) ([2865fdc](https://github.com/gb-redRabit/Onda/commit/2865fdc06af2824b307654efbdcecc67d499d970))
* cover change not reflected in library ([7a43f89](https://github.com/gb-redRabit/Onda/commit/7a43f899581fe0fc80032bcaec33a4e335291e2b))
* create + resume AudioContext within user gesture for video ([6014c59](https://github.com/gb-redRabit/Onda/commit/6014c593394a476abe8e47641d405c75f76e4cb2))
* createMediaElementSource before setting video src ([4d24f53](https://github.com/gb-redRabit/Onda/commit/4d24f53faf6f5657cf0c25d2cd82010e4874b872))
* crossfade silence, EQ bypass, preload cleanup, videoSourceNode, destroy ([64cb6e5](https://github.com/gb-redRabit/Onda/commit/64cb6e583c837ec35f7c8113d637c2f58a8f4e98))
* drop createMediaElementSource for videos - play audio natively ([da86a33](https://github.com/gb-redRabit/Onda/commit/da86a33ce33db30cbe4a3fe0685801b1c4d5908d))
* electron-store ESM import - lazy init z dynamic importem ([7f0f333](https://github.com/gb-redRabit/Onda/commit/7f0f333267f25ace3a06912db614e4bfe945dd82))
* ensure IPC-safe state values in useAudioPiP (coerce primitives, slice arrays) ([9e022e2](https://github.com/gb-redRabit/Onda/commit/9e022e22b45f1d0dfc892233b596f66d16085ac7))
* ErrorBoundary brak single root element - warning Transition ([12229f3](https://github.com/gb-redRabit/Onda/commit/12229f38c35c9d33bbf1f7b4b1b54447ea852fe8))
* folder type ratio - require &gt;= 70% dominance for pure type ([5c1219a](https://github.com/gb-redRabit/Onda/commit/5c1219a1e1fe0d49a4536ccdbe7972c66b7945cc))
* height chain - main flex-col + ErrorBoundary flex-1 zamiast h-full ([af2977d](https://github.com/gb-redRabit/Onda/commit/af2977d54f6f71e9b8076d0a32eaf6b1beffef12))
* mute toggle + ui redesign ([8a1f2b2](https://github.com/gb-redRabit/Onda/commit/8a1f2b229e06053bfd0cf01fb803e44a0699d6c9))
* PiP — timeUpdate propagates all fields, buttons work in minimal, cover/EQ fix ([b7d82c4](https://github.com/gb-redRabit/Onda/commit/b7d82c40c0b7c8df5c37f37fc9850fa9e7602e45))
* player shortcuts, playback optimizations and audio visuals ([8823e15](https://github.com/gb-redRabit/Onda/commit/8823e15590956eb7fca9743335cfb7833bcfdd98))
* pre-extract and cache video frame during scan ([4c4d199](https://github.com/gb-redRabit/Onda/commit/4c4d1990d5ccd40f3756e50b60c99f36d162e56a))
* **release:** remove invalid package-name input for v4 ([867f866](https://github.com/gb-redRabit/Onda/commit/867f8662f0e30b1da79fd734e96eb2163cc61f52))
* replace requestIdleCallback with immediate cover loading ([ad38b55](https://github.com/gb-redRabit/Onda/commit/ad38b55279999182d5267ac11ebc4de03a805d5b))
* resume AudioContext when connecting video element ([e313385](https://github.com/gb-redRabit/Onda/commit/e31338534e0d00c51dd459eae8b6db66cc4f5299))
* **stability:** Faza 1 - poprawki stabilności (8 zmian) ([74f5e7b](https://github.com/gb-redRabit/Onda/commit/74f5e7bd8c112ad86e07d8a0633b39f9e96c9488))
* **test:** platform-aware path handling for IPC guards and media server ([ee51887](https://github.com/gb-redRabit/Onda/commit/ee51887743db9fdff358dff7751fdf8d0b2b3812))
* **test:** use a writable platform-aware parent for extra-root tests ([ec6b370](https://github.com/gb-redRabit/Onda/commit/ec6b3706f0f84ced76be42fd3a9835a43f713438))
* three-tier video cover loading (IPC, canvas, video element) ([e69389b](https://github.com/gb-redRabit/Onda/commit/e69389b8a235c8951c4cf1aceeffb4a01082a27d))
* transcode unsupported audio codecs (AC3/DTS) for video playback ([b492302](https://github.com/gb-redRabit/Onda/commit/b492302aa62e9897bd189c9dc4e6a8b7291049a6))
* video covers, library refresh and status bar polish ([c592a35](https://github.com/gb-redRabit/Onda/commit/c592a352902bf6c4baa19a1ab980d3d5f6326359))
* VideoCard renders first frame via &lt;video&gt; element immediately ([3be5402](https://github.com/gb-redRabit/Onda/commit/3be5402b95c6d984fe4c0bb2010bfcd35cf2ce8a))
* volume distortion, video covers, scan ratio ([a765b32](https://github.com/gb-redRabit/Onda/commit/a765b3212b24d81bce991068e63a4f69f6afeaa0))


### Performance Improvements

* fast chunk-first transcoding for unsupported audio codecs ([212bc76](https://github.com/gb-redRabit/Onda/commit/212bc76e2e14bd19e72a6c9214bdc208692ceaf5))
* **performance:** Faza 2 - poprawki wydajności (7 zmian) ([65ff115](https://github.com/gb-redRabit/Onda/commit/65ff115c83b8e4d3d7994e5e310f6c43a6878b99))


### Miscellaneous Chores

* release 0.4.2 ([27aa754](https://github.com/gb-redRabit/Onda/commit/27aa7549383d540836a538349061c72d9751e719))

## [0.4.1](https://github.com/gb-redRabit/Onda/compare/v0.4.0...v0.4.1) (2026-09-12)


### Bug Fixes

* **build:** unpack sharp native libs, publish installers only ([ac60ea0](https://github.com/gb-redRabit/Onda/commit/ac60ea0e7e6b2c4182c86a08b22f12237f2eb8aa))
* **ci:** bound linux smoke test, assert window-created milestone ([529efd6](https://github.com/gb-redRabit/Onda/commit/529efd6e31a23dd2161f3e65c072ba7b3b7c1a63))
* **ci:** run linux smoke test headless (xvfb + no-sandbox) ([2865fdc](https://github.com/gb-redRabit/Onda/commit/2865fdc06af2824b307654efbdcecc67d499d970))
