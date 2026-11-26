<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Third-party notices

CPAB's own code is under GPL-3.0-or-later (see `LICENSE` and `NOTICE`). The work below ships inside the extension and keeps its own licence. The filter lists are also kept in the lists repository, https://github.com/cyclone9/CPAB-Lists, each snapshot as its own file with its source and licence. A package made with `npm run package` also holds a `SOURCES.md` that says which commit it was built from, where the source is and which files come from which list; the index files in `rules/` hold one labelled section per list, each under that list's licence.

<!-- lists:start -->
## EasyList

- **Title:** EasyList
- **Attribution:** The EasyList authors (https://easylist.to/)
- **Homepage:** https://easylist.to/
- **Source:** https://easylist.to/easylist/easylist.txt
- **Licence of the converted file:** CC BY-SA 4.0, SPDX `CC-BY-SA-4.0`, https://creativecommons.org/licenses/by-sa/4.0/
- **Licence of the list:** GPL-3.0-or-later or CC BY-SA 3.0 or later, at our choice. CPAB takes the CC BY-SA side, at version 4.0, for the converted file.
- **Snapshot:** 2026-11-06, version 202611062116, commit 6eab4df7213ac8271af09706b02998345b610e5a
- **Changes:** converted to declarativeNetRequest form, CSS and popup data by CPAB's build

## AdGuard Base filter

- **Title:** AdGuard Base filter
- **Attribution:** AdGuard (https://github.com/AdguardTeam/AdguardFilters)
- **Homepage:** https://github.com/AdguardTeam/AdguardFilters
- **Source:** https://filters.adtidy.org/extension/ublock/filters/2_without_easylist.txt
- **Licence of the converted file:** GPL-3.0-only, SPDX `GPL-3.0-only`, https://www.gnu.org/licenses/gpl-3.0.html
- **Licence of the list:** The repository LICENSE is the GPLv3 text and the list header points to it, with no "or later", so CPAB treats the list as GPL-3.0-only. The same text ships as LICENSE at the top of the package.
- **Snapshot:** 2026-11-06, version 2.5.2.60, commit e7cd2a9280589e0d652cf31d711de71ccb1bb6ac
- **Changes:** converted to declarativeNetRequest form, CSS and popup data by CPAB's build

## PersianBlocker

- **Title:** PersianBlocker
- **Attribution:** The PersianBlocker authors (https://github.com/PersianBlocker/PersianBlocker)
- **Homepage:** https://github.com/PersianBlocker/PersianBlocker
- **Source:** https://github.com/PersianBlocker/PersianBlocker
- **Licence of the converted file:** AGPL-3.0-only, SPDX `AGPL-3.0-only`, https://www.gnu.org/licenses/agpl-3.0.html
- **Licence of the list:** The repository LICENSE is the AGPLv3 text and the list headers say AGPLv3 with no "or later", so CPAB treats the list as AGPL-3.0-only.
- **Snapshot:** 2026-11-06, commit 65c37a658baedd871435662bdc409dbefae3b1ad
- **Changes:** converted to declarativeNetRequest form, CSS and popup data by CPAB's build
- **Files used:** `PersianBlocker-Deprecated.txt`, `PersianBlockerAds.txt`, `PersianBlockerTrackers.txt`, `PersianBlockerHosts.txt`, joined in that order
- **Copy in the package:** `rules/LICENSE.AGPL-3.0.txt`, beside the rule file
- **Where it lives:** `lists/persianblocker.txt`, with its licence in `lists/LICENSE.AGPL-3.0.txt`.

## EasyPrivacy

- **Title:** EasyPrivacy
- **Attribution:** The EasyList authors (https://easylist.to/)
- **Homepage:** https://easylist.to/
- **Source:** https://easylist.to/easylist/easyprivacy.txt
- **Licence of the converted file:** CC BY-SA 4.0, SPDX `CC-BY-SA-4.0`, https://creativecommons.org/licenses/by-sa/4.0/
- **Licence of the list:** GPL-3.0-or-later or CC BY-SA 3.0 or later, at our choice. CPAB takes the CC BY-SA side, at version 4.0, for the converted file.
- **Snapshot:** 2026-11-06, version 202611062116, commit 6eab4df7213ac8271af09706b02998345b610e5a
- **Changes:** converted to declarativeNetRequest form, CSS and popup data by CPAB's build

## HaGeZi Multi Light

- **Title:** HaGeZi Multi Light
- **Attribution:** HaGeZi (https://github.com/hagezi/dns-blocklists)
- **Homepage:** https://github.com/hagezi/dns-blocklists
- **Source:** https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/light.txt
- **Licence of the converted file:** GPL-3.0-only, SPDX `GPL-3.0-only`, https://www.gnu.org/licenses/gpl-3.0.html
- **Licence of the list:** The repository LICENSE is the GPLv3 text and the list header points to it, with no "or later", so CPAB treats the list as GPL-3.0-only. The same text ships as LICENSE at the top of the package.
- **Snapshot:** 2026-11-08, version 2026.1108.0907.29, commit 5c992c35301e6f3e4c84181b1dfd51873ca35a21
- **Changes:** converted to declarativeNetRequest form, CSS and popup data by CPAB's build

## AdGuard Popups filter

- **Title:** AdGuard Popups filter
- **Attribution:** AdGuard (https://github.com/AdguardTeam/AdguardFilters)
- **Homepage:** https://github.com/AdguardTeam/AdguardFilters
- **Source:** https://filters.adtidy.org/extension/ublock/filters/19.txt
- **Licence of the converted file:** GPL-3.0-only, SPDX `GPL-3.0-only`, https://www.gnu.org/licenses/gpl-3.0.html
- **Licence of the list:** The repository LICENSE is the GPLv3 text and the list header points to it, with no "or later", so CPAB treats the list as GPL-3.0-only. The same text ships as LICENSE at the top of the package.
- **Snapshot:** 2026-11-07, version 2.0.87.25, commit 360326836b0f101549f538ed4668d6c4884133bc
- **Changes:** converted to declarativeNetRequest form, CSS and popup data by CPAB's build

## AdGuard Widgets filter

- **Title:** AdGuard Widgets filter
- **Attribution:** AdGuard (https://github.com/AdguardTeam/AdguardFilters)
- **Homepage:** https://github.com/AdguardTeam/AdguardFilters
- **Source:** https://filters.adtidy.org/extension/ublock/filters/22.txt
- **Licence of the converted file:** GPL-3.0-only, SPDX `GPL-3.0-only`, https://www.gnu.org/licenses/gpl-3.0.html
- **Licence of the list:** The repository LICENSE is the GPLv3 text and the list header points to it, with no "or later", so CPAB treats the list as GPL-3.0-only. The same text ships as LICENSE at the top of the package.
- **Snapshot:** 2026-11-07, version 2.0.15.49, commit efb922d1da13ca0ce81a35e52e2394d319844ed7
- **Changes:** converted to declarativeNetRequest form, CSS and popup data by CPAB's build

## Fanboy's Social Blocking List

- **Title:** Fanboy's Social Blocking List
- **Attribution:** The EasyList authors (https://easylist.to/)
- **Homepage:** https://easylist.to/
- **Source:** https://easylist.to/easylist/fanboy-social.txt
- **Licence of the converted file:** CC BY-SA 4.0, SPDX `CC-BY-SA-4.0`, https://creativecommons.org/licenses/by-sa/4.0/
- **Licence of the list:** GPL-3.0-or-later or CC BY-SA 3.0 or later, at our choice. CPAB takes the CC BY-SA side, at version 4.0, for the converted file.
- **Snapshot:** 2026-11-07, version 202611072044, commit 25b9c58ab288bd50d50cc63ae8b82073cca1129b
- **Changes:** converted to declarativeNetRequest form, CSS and popup data by CPAB's build

## HaGeZi Threat Intelligence Feeds - mini

- **Title:** HaGeZi Threat Intelligence Feeds - mini
- **Attribution:** HaGeZi (https://github.com/hagezi/dns-blocklists)
- **Homepage:** https://github.com/hagezi/dns-blocklists
- **Source:** https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/tif.mini.txt
- **Licence of the converted file:** GPL-3.0-only, SPDX `GPL-3.0-only`, https://www.gnu.org/licenses/gpl-3.0.html
- **Licence of the list:** The repository LICENSE is the GPLv3 text and the list header points to it, with no "or later", so CPAB treats the list as GPL-3.0-only. The same text ships as LICENSE at the top of the package.
- **Snapshot:** 2026-11-07, version 2026.1107.2046.07, commit 0b80dc0514c85663d7338d2dadaf7b09a0cd76ca
- **Changes:** converted to declarativeNetRequest warning and block rules by CPAB's build

## uBlock filters - Badware risks

- **Title:** uBlock filters - Badware risks
- **Attribution:** uBlock Origin (https://github.com/uBlockOrigin/uAssets)
- **Homepage:** https://github.com/uBlockOrigin/uAssets
- **Source:** https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt
- **Licence of the converted file:** GPL-3.0-only, SPDX `GPL-3.0-only`, https://www.gnu.org/licenses/gpl-3.0.html
- **Licence of the list:** The repository LICENSE is the GPLv3 text and the list header points to it, with no "or later", so CPAB treats the list as GPL-3.0-only. The same licence ships as LICENSE at the top of the package.
- **Snapshot:** 2026-11-07, commit 3badba2c3a27300459d96de360da38c9f69829e3
- **Changes:** converted to declarativeNetRequest warning and block rules by CPAB's build

## HaGeZi NSFW

- **Title:** HaGeZi NSFW
- **Attribution:** HaGeZi (https://github.com/hagezi/dns-blocklists)
- **Homepage:** https://github.com/hagezi/dns-blocklists
- **Source:** https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/nsfw.txt
- **Licence of the converted file:** GPL-3.0-only, SPDX `GPL-3.0-only`, https://www.gnu.org/licenses/gpl-3.0.html
- **Licence of the list:** The repository LICENSE is the GPLv3 text and the list header points to it, with no "or later", so CPAB treats the list as GPL-3.0-only. The same text ships as LICENSE at the top of the package.
- **Snapshot:** 2026-11-07, version 2026.1107.1617.39, commit 3cba4065c1273abd841c7f8ff42b882c620382cb
- **Changes:** converted to a declarativeNetRequest rule that sends listed sites to a blocked page, by CPAB's build

## Have I Been Pwned breaches

- **Title:** Have I Been Pwned breaches
- **Attribution:** Have I Been Pwned (https://haveibeenpwned.com/)
- **Homepage:** https://haveibeenpwned.com/PwnedWebsites
- **Source:** https://haveibeenpwned.com/api/v3/breaches
- **Licence of the converted file:** CC BY 4.0, SPDX `CC-BY-4.0`, https://creativecommons.org/licenses/by/4.0/
- **Licence of the list:** The API documentation, section "License - breach & paste APIs", puts the breach data under CC BY 4.0. The Terms of Use, clause 1.3, let the unauthenticated breach catalogue endpoints, /breaches included, be used for any lawful purpose, including within commercial products and for the benefit of third parties. Clause 2.1(a)(iv) asks for clear and visible attribution with a hyperlink to haveibeenpwned.com.
- **Snapshot:** 2026-11-07, SHA-256 cd399da32e80af36470515e11f38c2daddbec48801859084cf27bfbb73ecfad7
- **Changes:** filtered to verified breaches with a domain; reduced to name, title and year, by CPAB's build

## Leakfa breached Iranian sites

- **Title:** Leakfa breached Iranian sites
- **Attribution:** Leakfa (https://leakfa.com/)
- **Homepage:** https://leakfa.com/
- **Source:** https://raw.githubusercontent.com/Leakfarsi/Leakfa-Alert/domains/leaks.json
- **Licence of the converted file:** MIT, SPDX `MIT`, https://github.com/Leakfarsi/Leakfa-Alert/blob/domains/LICENSE
- **Licence of the list:** LICENSE on the domains branch of Leakfarsi/Leakfa-Alert, the branch whose only content is leaks.json: the MIT text, "Copyright (c) 2026 Leakfa", since the branch's first commit cfff97a (2026-07-02). The main branch carries the same LICENSE and both READMEs say the project is released under MIT. Read on 2026-11-08.
- **Snapshot:** 2026-11-08, commit e38bd2af25912896d658caba6a26c0642b7a9cba
- **Changes:** reduced to domain and the site's English and Persian names; descriptions, related links and company-response ratings dropped; four global platforms dropped, by CPAB's build
- **Copy in the package:** `rules/LICENSE.MIT-Leakfa.txt`, beside the rule file
<!-- lists:end -->

## Vazirmatn

- **Title:** Vazirmatn (Regular, Medium and Bold)
- **Attribution:** Copyright 2015 The Vazirmatn Project Authors (https://github.com/rastikerdar/vazirmatn)
- **Source:** https://github.com/rastikerdar/vazirmatn
- **Licence:** SIL Open Font License 1.1, SPDX `OFL-1.1`, https://openfontlicense.org/open-font-license-official-text/
- **Copy in the package:** `assets/fonts/OFL.txt`, beside the font files
- **Taken on:** 2026-11-04, from the CPBS brand system (`cpab/preview/fonts/`), unmodified
