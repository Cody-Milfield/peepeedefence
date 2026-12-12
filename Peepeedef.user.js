// ==UserScript==
// @name         peepeedef
// @description  Showing how much ready to send defence army ye have in yer villages to help other tribal members
// @namespace    tw2-peepeedef
// @version      1.7.2
// @match        https://*.tribalwars2.com/game.php*
// @match        https://*.tribalwars2.com/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @connect      discord.com
// @homepageURL  https://github.com/Cody-Milfield/peepeedefence
// @supportURL   https://github.com/Cody-Milfield/peepeedefence/issues
// @updateURL    https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/Peepeedef.user.js
// @downloadURL  https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/Peepeedef.user.js
// @icon         https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/peepeedef.jpeg
// ==/UserScript==

/*!
 * Peepeedefence v1.7.2
 * Sat, 12 Dec 2026 13:11 Cet
 * Developed by Alternate
 *
 * This work is free. You can redistribute it and/or modify it under the
 * terms of the Do What The Fuck You Want To Public License, Version 2,
 * as published by Sam Hocevar. See the LICENCE file for more details.
 */

(function () {
    'use strict';

    const gameWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

    if (gameWindow.__TW2_DEFOWIEC_LOADED__) {
        return;
    }
    gameWindow.__TW2_DEFOWIEC_LOADED__ = true;

    const STORAGE_KEY = 'tw2_defowiec_settings_v2';
    const ACTIVE_TAB_KEY = 'tw2_defowiec_active_tab_v2';
    const WINDOW_POSITION_KEY = 'tw2_defowiec_window_position_v1';

    const PEEPEEDEFOWIEC_ICON_URL = 'https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/peepeedef.jpeg';

    const DEF_UNITS = [
        { key: 'spear', label: 'Pikinier', short: 'Pik', provisions: 1, buildSeconds: 90, group: 'infantry', icon: 'icon-unit-spear' },
        { key: 'sword', label: 'Miecznik', short: 'Miecz', provisions: 1, buildSeconds: 120, group: 'infantry', icon: 'icon-unit-sword' },
        { key: 'archer', label: 'Łucznik', short: 'Łuk', provisions: 1, buildSeconds: 140, group: 'infantry', icon: 'icon-unit-archer' },
        { key: 'heavy_cavalry', label: 'Ciężka kawaleria', short: 'CK', provisions: 6, buildSeconds: 480, group: 'cavalry', icon: 'icon-unit-heavy_cavalry' },
        { key: 'trebuchet', label: 'Trebusz', short: 'Treb', provisions: 10, buildSeconds: 1200, group: 'siege', icon: 'icon-unit-trebuchet' },
        { key: 'catapult', label: 'Katapulta', short: 'Kat', provisions: 8, buildSeconds: 450, group: 'siege', icon: 'icon-unit-catapult' }
    ];

    // Stałe koszty rekrutacji jednostek w Tribal Wars 2.
    // Kalkulator jest wyłącznie informacyjny i nie wykonuje żadnych działań w grze.
    const WOJO_UNITS = [
        { key: 'spear', label: 'Pikinier', wood: 50, clay: 30, iron: 20, food: 1 },
        { key: 'sword', label: 'Miecznik', wood: 30, clay: 30, iron: 70, food: 1 },
        { key: 'archer', label: 'Łucznik', wood: 80, clay: 30, iron: 60, food: 1 },
        { key: 'heavy_cavalry', label: 'Ciężka kawaleria', wood: 200, clay: 150, iron: 600, food: 6 },
        { key: 'trebuchet', label: 'Trebusz', wood: 4000, clay: 2000, iron: 2000, food: 10 },
        { key: 'catapult', label: 'Katapulta', wood: 320, clay: 400, iron: 100, food: 8 }
    ];

    const ALL_KNOWN_UNITS = [
        'spear', 'sword', 'axe', 'archer',
        'light_cavalry', 'mounted_archer', 'heavy_cavalry',
        'ram', 'catapult', 'berserker', 'trebuchet', 'snob', 'knight'
    ];

    // Potwierdzona polska tabela produkcji godzinowej x1, poziomy 0–30.
    const RESOURCE_PRODUCTION_PER_HOUR = [
        0, 150, 166, 184, 205, 228, 254, 283, 315, 352, 394,
        440, 492, 551, 617, 692, 775, 869, 975, 1093, 1227,
        1377, 1546, 1736, 1950, 2190, 2460, 2763, 3105, 3489, 3920
    ];
    const COIN_RESOURCE_COST = { wood: 28000, clay: 30000, iron: 25000 };
    function getResourceProductionPerHour(level) {
        const normalizedLevel = Math.max(0, Math.min(30, Math.floor(Number(level) || 0)));
        return RESOURCE_PRODUCTION_PER_HOUR[normalizedLevel] || 0;
    }

    const DEFAULT_SETTINGS = {
        includeInVillage: true,
        includeRecruiting: false,
        includeReturning: false,
        includeSupportingOwn: false,
        includeSupportingAllies: false,
        includeOutgoingAttacks: false,
        packProvisions: 300,
        minPackRatio: 0.7,
        barracksBonusPercent: 0,
        commanderyBonusPercent: 0,
        selectedUnits: {
            spear: true,
            sword: true,
            archer: true,
            heavy_cavalry: true,
            trebuchet: true,
            catapult: false
        },
        villageFilter: '',
        onlyDefVillages: false,
        sortBy: 'provisions_desc',
        reportTitle: 'RAPORT OBRONNY - STAN WOJSK DEF',
        reportIncludeVillageList: true,
        reportOnlyFullPacks: false,
        discordWebhookUrl: '',
        discordEnabled: false
    };

    const state = {
        settings: loadSettings(),
        activeTab: loadActiveTab(),
        isOpen: false,
        isScanning: false,
        lastScan: null,
        scanError: null,
        scanMeta: { villages: null, wojo: null, academy: null },
        freeProvisionsByVillage: {},
        services: null,
        discordMonitorTimer: null,
        discordPollInProgress: false,
        discordBaselineReady: false,
        ui: {
            launcher: null,
            window: null,
            tabs: {},
            panels: {},
            statusBadge: null
        }
    };

    function loadSettings() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
            }
            const parsed = JSON.parse(raw);
            const merged = {
                ...DEFAULT_SETTINGS,
                ...parsed,
                selectedUnits: {
                    ...DEFAULT_SETTINGS.selectedUnits,
                    ...(parsed.selectedUnits || {})
                }
            };
            // Migracja starej wartości domyślnej; własny rozmiar paczki pozostaje bez zmian.
            if (Number(parsed.packProvisions) === 20000) merged.packProvisions = 300;
            // Zliczanie DEF zawsze korzysta z jednostek dostępnych w wiosce.
            merged.includeInVillage = true;
            merged.includeRecruiting = false;
            merged.includeReturning = false;
            merged.includeSupportingOwn = false;
            merged.includeSupportingAllies = false;
            merged.includeOutgoingAttacks = false;
            return merged;
        } catch (err) {
            return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
        }
    }

    function saveSettings() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
        } catch (err) {
        }
    }

    function loadActiveTab() {
        try {
            const saved = localStorage.getItem(ACTIVE_TAB_KEY);
            if (saved && ['summary', 'villages', 'wojo', 'academy', 'settings', 'authors', 'report', 'discord'].includes(saved)) {
                return saved;
            }
        } catch (err) {
        }
        return 'summary';
    }

    function saveActiveTab(tabKey) {
        state.activeTab = tabKey;
        try {
            localStorage.setItem(ACTIVE_TAB_KEY, tabKey);
        } catch (err) {
        }
    }

    function formatNumber(num) {
        const value = Math.round(Number(num) || 0);
        return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    }

    function formatDecimal(num, digits = 2) {
        const value = Number(num) || 0;
        return value.toFixed(digits).replace('.', ',');
    }

    function formatDuration(totalSeconds) {
        const sec = Math.max(0, Math.round(totalSeconds || 0));
        const days = Math.floor(sec / 86400);
        const hours = Math.floor((sec % 86400) / 3600);
        const minutes = Math.floor((sec % 3600) / 60);

        const parts = [];
        if (days > 0) parts.push(`${days}d`);
        if (hours > 0 || days > 0) parts.push(`${hours}h`);
        parts.push(`${minutes}m`);
        return parts.join(' ');
    }

    function escapeHtml(text) {
        return String(text ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getUnitMeta(unitKey) {
        return DEF_UNITS.find((u) => u.key === unitKey) || {
            key: unitKey,
            label: unitKey,
            short: unitKey,
            provisions: 1,
            buildSeconds: 120,
            group: 'infantry',
            icon: ''
        };
    }

    function createEmptyUnitMap() {
        const map = {};
        for (const u of DEF_UNITS) {
            map[u.key] = 0;
        }
        return map;
    }

    function addUnitMaps(target, source) {
        for (const u of DEF_UNITS) {
            target[u.key] = (target[u.key] || 0) + (Number(source?.[u.key]) || 0);
        }
    }

    function extractDefUnitsFromObject(rawUnits) {
        const result = createEmptyUnitMap();
        if (!rawUnits || typeof rawUnits !== 'object') return result;

        for (const u of DEF_UNITS) {
            const val = rawUnits[u.key];
            if (typeof val === 'number') {
                result[u.key] += val;
            } else if (val && typeof val === 'object') {
                result[u.key] += Number(val.available ?? val.in_town ?? val.total ?? val.amount ?? val.count ?? 0) || 0;
            }
        }
        return result;
    }

    function resolveGameServices() {
        // Pobieraj aktualny serwis z injectora; cache mógł wskazywać nieaktualny model po odświeżeniu świata.
        const injector = gameWindow.injector;
        if (!injector || typeof injector.get !== 'function') {
            return null;
        }

        const safeGet = (name) => {
            try {
                return injector.get(name);
            } catch (e) {
                return null;
            }
        };

        const modelDataService = safeGet('modelDataService');
        const $rootScope = safeGet('$rootScope');
        const eventTypeProvider = safeGet('eventTypeProvider');

        if (!modelDataService) {
            return null;
        }

        state.services = {
            injector,
            modelDataService,
            $rootScope,
            eventTypeProvider,
            transferredSharedDataService: safeGet('transferredSharedDataService'),
            overviewService: safeGet('overviewService'),
            villageService: safeGet('villageService'),
            armyService: safeGet('armyService'),
            socketService: safeGet('socketService'),
            routeProvider: safeGet('routeProvider')
        };

        return state.services;
    }

    function getVillagesFromModel(modelDataService) {
        let rawVillages = null;

        try {
            if (typeof modelDataService?.getVillages === 'function') {
                rawVillages = modelDataService.getVillages();
            }

            if (!rawVillages || (typeof rawVillages === 'object' && Object.keys(rawVillages).length === 0)) {
                const character = typeof modelDataService?.getSelectedCharacter === 'function'
                    ? modelDataService.getSelectedCharacter()
                    : null;
                if (character && typeof character.getVillages === 'function') {
                    rawVillages = character.getVillages();
                }
            }
        } catch (e) {
            rawVillages = null;
        }

        if (!rawVillages) return [];
        if (Array.isArray(rawVillages)) return rawVillages.filter(Boolean);
        if (rawVillages instanceof Map) return Array.from(rawVillages.values()).filter(Boolean);
        if (typeof rawVillages === 'object') return Object.values(rawVillages).filter(Boolean);
        return [];
    }

    function getBuildingLevel(villageObj, buildingKeys) {
        const keys = Array.isArray(buildingKeys) ? buildingKeys : [buildingKeys];
        try {
            const buildingData = typeof villageObj?.getBuildingData === 'function'
                ? villageObj.getBuildingData()
                : villageObj?.buildingData;
            for (const key of keys) {
                if (buildingData && typeof buildingData.getBuildingLevel === 'function') {
                    const level = Number(buildingData.getBuildingLevel(key));
                    if (Number.isFinite(level) && level >= 0) return level;
                }
                const levels = buildingData && typeof buildingData.getBuildingLevels === 'function'
                    ? buildingData.getBuildingLevels()
                    : buildingData?.levels || buildingData?.buildingLevels || buildingData;
                const raw = levels?.[key];
                const level = Number(raw?.level ?? raw);
                if (Number.isFinite(level) && level >= 0) return level;
            }
        } catch (e) { }
        return 0;
    }

    function getVillageBonuses(villageObj) {
        const barracksLevel = getBuildingLevel(villageObj, 'barracks');
        const barracksBonus = (barracksLevel >= 10 ? 5 : 0)
            + (barracksLevel >= 20 ? 10 : 0)
            + (barracksLevel >= 25 ? 15 : 0);
        const orderHallLevel = getBuildingLevel(villageObj, ['hall_of_order', 'hallOfOrder', 'commandery']);
        return {
            barracksLevel,
            barracksBonus,
            orderHallLevel,
            commanderyBonus: Math.min(10, Math.max(0, orderHallLevel))
        };
    }

    // TW2 model: village.data.resources.food is the free provision count.
    // Verified against the in-game population display (e.g. AL-A01: 3407).
    function getFreeProvisionsFromVillage(villageObj) {
        const data = villageObj?.data || villageObj || {};
        const raw = data.resources?.food;
        if (raw === null || raw === undefined || raw === '') return null;
        const value = Number(raw);
        return Number.isFinite(value) && value >= 0 ? value : null;
    }

    function getVillageResource(villageObj, resourceKey) {
        const data = villageObj?.data || villageObj || {};
        const resources = data.resources || villageObj?.resources || null;
        if (!resources) return null;
        const raw = resources[resourceKey];
        if (raw === null || raw === undefined || raw === '') return null;
        const value = Number(raw);
        return Number.isFinite(value) && value >= 0 ? value : null;
    }

    function getVillageResourceStock(villageObj) {
        try {
            const data = villageObj?.data || villageObj || {};
            const resourcesModel = typeof villageObj?.getResources === 'function'
                ? villageObj.getResources()
                : (villageObj?.resources || data.resources || null);
            const computed = resourcesModel && typeof resourcesModel.getComputed === 'function'
                ? resourcesModel.getComputed()
                : (resourcesModel?.computed || resourcesModel || {});
            const readStock = (key) => {
                const value = computed?.[key];
                const raw = value?.currentStock ?? value?.current_stock ?? value?.stock ?? value;
                if (raw === null || raw === undefined || raw === '') return null;
                const stock = Number(raw);
                return Number.isFinite(stock) && stock >= 0 ? stock : null;
            };
            return { wood: readStock('wood'), clay: readStock('clay'), iron: readStock('iron') };
        } catch (e) {
            return { wood: null, clay: null, iron: null };
        }
    }

    function parseSingleVillage(villageObj) {
        const data = villageObj?.data || villageObj || {};
        const position = typeof villageObj?.getPosition === 'function' ? villageObj.getPosition() : null;
        const id = (typeof villageObj?.getId === 'function' ? villageObj.getId() : null)
            ?? data.villageId ?? data.id ?? villageObj?.id ?? Math.random().toString(36).slice(2);
        const name = (typeof villageObj?.getName === 'function' ? villageObj.getName() : null)
            || data.name || villageObj?.name || `Wioska #${id}`;
        const x = (typeof villageObj?.getX === 'function' ? villageObj.getX() : null)
            ?? data.x ?? villageObj?.x ?? position?.x ?? '?';
        const y = (typeof villageObj?.getY === 'function' ? villageObj.getY() : null)
            ?? data.y ?? villageObj?.y ?? position?.y ?? '?';
        const coords = `${x}|${y}`;
        const academyLevel = getBuildingLevel(villageObj, 'academy');
        const economyBuildings = {
            timberCamp: getBuildingLevel(villageObj, 'timber_camp'),
            clayPit: getBuildingLevel(villageObj, 'clay_pit'),
            ironMine: getBuildingLevel(villageObj, 'iron_mine')
        };
        const economyProduction = {
            timberCamp: getResourceProductionPerHour(economyBuildings.timberCamp),
            clayPit: getResourceProductionPerHour(economyBuildings.clayPit),
            ironMine: getResourceProductionPerHour(economyBuildings.ironMine)
        };
        const resourceStock = getVillageResourceStock(villageObj);
        const buildingBonuses = getVillageBonuses(villageObj);
        const freeProvisions = getFreeProvisionsFromVillage(villageObj);
        // Koszary muszą korzystać z bieżącego stanu magazynu, a nie z surowych
        // pól modelu village.data.resources, które mogą być obiektami modelu.
        // getVillageResourceStock odczytuje getResources().getComputed().currentStock;
        // prymitywne wartości z modelu pozostają bezpiecznym fallbackiem.
        const resources = {
            wood: resourceStock.wood ?? getVillageResource(villageObj, 'wood'),
            clay: resourceStock.clay ?? getVillageResource(villageObj, 'clay'),
            iron: resourceStock.iron ?? getVillageResource(villageObj, 'iron')
        };

        const inVillage = createEmptyUnitMap();
        const recruiting = createEmptyUnitMap();
        const returning = createEmptyUnitMap();
        const supportingOwn = createEmptyUnitMap();
        const supportingAllies = createEmptyUnitMap();
        const outgoingAttacks = createEmptyUnitMap();

        const unitInfoModel = typeof villageObj?.getUnitInfo === 'function'
            ? villageObj.getUnitInfo()
            : null;
        const unitInfo =
            villageObj?.unitInfo?.units ||
            data.unitInfo?.units ||
            (unitInfoModel && typeof unitInfoModel.getUnits === 'function' ? unitInfoModel.getUnits() : null) ||
            villageObj?.unitInfo ||
            data.unitInfo ||
            data.units ||
            null;
        const unitInfoData = unitInfo?.data || unitInfo || {};

        if (unitInfoData.availableUnits) {
            addUnitMaps(inVillage, extractDefUnitsFromObject(unitInfoData.availableUnits));
        } else if (unitInfoData.in_town) {
            addUnitMaps(inVillage, extractDefUnitsFromObject(unitInfoData.in_town));
        } else if (unitInfoData.units) {
            addUnitMaps(inVillage, extractDefUnitsFromObject(unitInfoData.units));
        } else {
            addUnitMaps(inVillage, extractDefUnitsFromObject(unitInfoData));
        }


        const commandListObj =
            (typeof villageObj?.getCommandListModel === 'function' ? villageObj.getCommandListModel() : null) ||
            villageObj?.commandListModel ||
            data.commands ||
            null;

        const rawCommands =
            commandListObj?.data?.commands ||
            commandListObj?.commands ||
            (Array.isArray(commandListObj) ? commandListObj : null) ||
            [];

        const commandsArray = Array.isArray(rawCommands)
            ? rawCommands
            : typeof rawCommands === 'object'
                ? Object.values(rawCommands)
                : [];

        const ownerId = data.character_id ?? data.characterId ?? null;

        for (const cmdWrapper of commandsArray) {
            const cmd = cmdWrapper?.data || cmdWrapper;
            if (!cmd || typeof cmd !== 'object') continue;

            const cmdUnits = extractDefUnitsFromObject(cmd.units || cmd.army || cmd);
            const direction = String(cmd.direction || '').toLowerCase();
            const type = String(cmd.type || cmd.command_type || '').toLowerCase();
            const isReturning = Boolean(cmd.returning || direction === 'back' || type === 'return');

            if (isReturning) {
                addUnitMaps(returning, cmdUnits);
            } else if (type === 'support' || type === 'relocate') {
                const targetOwner = cmd.target_character_id ?? cmd.targetCharacterId ?? null;
                if (ownerId !== null && targetOwner !== null && String(ownerId) === String(targetOwner)) {
                    addUnitMaps(supportingOwn, cmdUnits);
                } else {
                    addUnitMaps(supportingAllies, cmdUnits);
                }
            } else if (type === 'attack') {
                addUnitMaps(outgoingAttacks, cmdUnits);
            }
        }

        const outsideList =
            unitInfoData.support ||
            unitInfoData.supporting ||
            unitInfoData.outside ||
            null;

        if (Array.isArray(outsideList)) {
            for (const sup of outsideList) {
                const supUnits = extractDefUnitsFromObject(sup?.units || sup);
                const targetOwner = sup?.target_character_id ?? sup?.character_id ?? null;
                if (ownerId !== null && targetOwner !== null && String(ownerId) === String(targetOwner)) {
                    addUnitMaps(supportingOwn, supUnits);
                } else {
                    addUnitMaps(supportingAllies, supUnits);
                }
            }
        } else if (outsideList && typeof outsideList === 'object') {
            addUnitMaps(supportingOwn, extractDefUnitsFromObject(outsideList));
        }

        let offProvisions = 0;
        const offKeys = ['axe', 'light_cavalry', 'mounted_archer', 'ram', 'catapult', 'berserker'];
        const offCosts = { axe: 1, light_cavalry: 4, mounted_archer: 5, ram: 5, catapult: 8, berserker: 6 };
        const rawCheck = unitInfoData.availableUnits || unitInfoData.in_town || unitInfoData.units || unitInfoData || {};
        for (const k of offKeys) {
            const val = rawCheck[k];
            const cnt = typeof val === 'number'
                ? val
                : Number(val?.total ?? val?.available ?? val?.in_town ?? val?.amount ?? 0) || 0;
            offProvisions += cnt * (offCosts[k] || 1);
        }

        return {
            id,
            name,
            coords,
            x,
            y,
            freeProvisions,
            resources,
            academyLevel,
            economyBuildings,
            economyProduction,
            resourceStock,
            buildingBonuses,
            sources: {
                inVillage,
                recruiting,
                returning,
                supportingOwn,
                supportingAllies,
                outgoingAttacks
            },
            offProvisions
        };
    }

    function computeEffectiveUnitsForVillage(villageRecord) {
        const s = state.settings;
        const combined = createEmptyUnitMap();

        if (s.includeInVillage) addUnitMaps(combined, villageRecord.sources.inVillage);
        if (s.includeReturning) addUnitMaps(combined, villageRecord.sources.returning);
        if (s.includeSupportingOwn) addUnitMaps(combined, villageRecord.sources.supportingOwn);
        if (s.includeSupportingAllies) addUnitMaps(combined, villageRecord.sources.supportingAllies);
        if (s.includeOutgoingAttacks) addUnitMaps(combined, villageRecord.sources.outgoingAttacks);

        for (const u of DEF_UNITS) {
            if (!s.selectedUnits[u.key]) {
                combined[u.key] = 0;
            }
        }

        let totalProvisions = 0;
        let totalUnits = 0;
        let infantrySeconds = 0;
        let cavalrySeconds = 0;
        let siegeSeconds = 0;

        const barracksFactor = Math.max(0.1, 1 - (Number(villageRecord.buildingBonuses?.barracksBonus) || 0) / 100);
        const commanderyFactor = 1;

        for (const u of DEF_UNITS) {
            const count = combined[u.key] || 0;
            totalUnits += count;
            totalProvisions += count * u.provisions;

            if (u.group === 'infantry') {
                infantrySeconds += count * u.buildSeconds * barracksFactor;
            } else if (u.group === 'cavalry') {
                cavalrySeconds += count * u.buildSeconds * barracksFactor;
            } else if (u.group === 'siege') {
                siegeSeconds += count * u.buildSeconds * commanderyFactor;
            }
        }

        const buildTimeSeconds = Math.max(infantrySeconds, cavalrySeconds, siegeSeconds);
        const packProvisions = Math.max(1, Number(s.packProvisions) || 300);
        const packRatio = totalProvisions / packProvisions;
        const isFullPack = packRatio >= (Number(s.minPackRatio) || 0.7);

        return {
            ...villageRecord,
            units: combined,
            totalUnits,
            totalProvisions,
            buildTimeSeconds,
            packRatio,
            isFullPack
        };
    }

    const SCAN_FIELDS = {
        villages: ['sources', 'buildingBonuses', 'offProvisions'],
        wojo: ['resources', 'freeProvisions'],
        academy: ['academyLevel', 'resourceStock', 'economyBuildings', 'economyProduction']
    };

    function mergeSectionSnapshot(parsedVillages, section) {
        const fields = SCAN_FIELDS[section];
        if (!fields) return;
        const previous = state.lastScan?.rawVillages || [];
        const previousByKey = new Map(previous.map(v => [`${v.id}`, v]));
        const merged = parsedVillages.map(fresh => {
            const old = previousByKey.get(`${fresh.id}`) || {};
            const result = { ...old, id: fresh.id, name: fresh.name, coords: fresh.coords, x: fresh.x, y: fresh.y };
            for (const field of fields) result[field] = fresh[field];
            // Pierwszy skan musi wypełnić również pola innych zakładek, aby nie pokazywać fałszywych zer.
            if (!state.lastScan) Object.assign(result, fresh);
            return result;
        });
        state.lastScan = {
            timestamp: new Date(),
            rawVillages: merged
        };
        state.scanMeta[section] = new Date();
    }

    function readAndParseVillages() {
        const services = resolveGameServices();
        if (!services || !services.modelDataService) {
            throw new Error('Oczekiwanie na dane świata gry...');
        }
        const rawVillages = getVillagesFromModel(services.modelDataService);
        if (!rawVillages || rawVillages.length === 0) {
            throw new Error('Nie wykryto wiosek gracza w modelu gry. Sprawdź, czy świat jest w pełni załadowany.');
        }
        return rawVillages.map(parseSingleVillage);
    }

    function refreshScanSection(section, options = {}) {
        if (state.isScanning) return false;
        state.isScanning = true;
        state.scanError = null;
        let succeeded = false;
        try {
            const parsedVillages = readAndParseVillages();
            mergeSectionSnapshot(parsedVillages, section);
            succeeded = true;
        } catch (err) {
            const sectionLabel = ({ villages: 'Paczek Def', wojo: 'Koszar', academy: 'Akademii' })[section] || section;
            state.scanError = `Błąd odświeżania ${sectionLabel}: ${err?.message || err}`;
        } finally {
            state.isScanning = false;
            if (options.render !== false) renderAll();
            updateLauncherBadge();
        }
        return succeeded;
    }

    function runScan(silent = false) {
        if (state.isScanning) return;
        state.isScanning = true;
        state.scanError = null;
        const sections = ['villages', 'wojo', 'academy'];
        try {
            for (const section of sections) {
                const parsedVillages = readAndParseVillages();
                mergeSectionSnapshot(parsedVillages, section);
            }
        } catch (err) {
            state.scanError = `Błąd pełnego skanu: ${err?.message || err}`;
        } finally {
            state.isScanning = false;
            if (!silent || state.isOpen) renderAll();
            updateLauncherBadge();
        }
    }

    function bindSectionRefresh(panel, section, label) {
        const button = panel?.querySelector(`[data-refresh-section="${section}"]`);
        if (button) button.addEventListener('click', () => refreshScanSection(section));
    }

    function getAggregatedReport() {
        const rawVillages = state.lastScan?.rawVillages || [];
        const calculated = rawVillages.map(computeEffectiveUnitsForVillage);

        const totals = createEmptyUnitMap();
        let totalUnits = 0;
        let totalProvisions = 0;
        let fullPacksCount = 0;
        let totalEquivalentPacks = 0;
        let maxBuildTimeSeconds = 0;
        let sumBuildTimeSeconds = 0;
        let sumBarracksBonus = 0;
        let sumCommanderyBonus = 0;

        const packSize = Math.max(1, Number(state.settings.packProvisions) || 300);

        for (const v of calculated) {
            addUnitMaps(totals, v.units);
            totalUnits += v.totalUnits;
            totalProvisions += v.totalProvisions;
            if (v.isFullPack) fullPacksCount += 1;
            if (v.buildTimeSeconds > maxBuildTimeSeconds) {
                maxBuildTimeSeconds = v.buildTimeSeconds;
            }
            sumBuildTimeSeconds += v.buildTimeSeconds;
            sumBarracksBonus += Number(v.buildingBonuses?.barracksBonus) || 0;
            sumCommanderyBonus += Number(v.buildingBonuses?.commanderyBonus) || 0;
        }

        totalEquivalentPacks = totalProvisions / packSize;

        return {
            villages: calculated,
            totals,
            totalUnits,
            totalProvisions,
            fullPacksCount,
            totalEquivalentPacks,
            maxBuildTimeSeconds,
            avgBuildTimeSeconds: calculated.length ? sumBuildTimeSeconds / calculated.length : 0,
            avgBarracksBonus: calculated.length ? sumBarracksBonus / calculated.length : 0,
            avgCommanderyBonus: calculated.length ? sumCommanderyBonus / calculated.length : 0
        };
    }

    function generateBBCodeReport(agg) {
        const s = state.settings;
        const nowStr = state.lastScan?.timestamp
            ? state.lastScan.timestamp.toLocaleString('pl-PL')
            : new Date().toLocaleString('pl-PL');

        const lines = [];
        lines.push(`[b]${s.reportTitle || 'RAPORT OBRONNY - STAN WOJSK DEF'}[/b]`);
        lines.push(`[i]Wygenerowano: ${nowStr} | Wiosek: ${agg.villages.length}[/i]`);
        lines.push('');
        lines.push('[b]1. Podsumowanie ogólne:[/b]');
        lines.push(`• Łączny prowiant DEF: [b]${formatNumber(agg.totalProvisions)}[/b]`);
        lines.push(`• Pełne paczki DEF (${formatNumber(s.packProvisions)} prow., próg ${Math.round(s.minPackRatio * 100)}%): [b]${agg.fullPacksCount}[/b] (ekwiwalent: [b]${formatDecimal(agg.totalEquivalentPacks)}[/b] paczek)`);
        lines.push('');
        lines.push('[b]2. Stan jednostek defensywnych:[/b]');

        for (const u of DEF_UNITS) {
            if (!s.selectedUnits[u.key]) continue;
            const cnt = agg.totals[u.key] || 0;
            const prov = cnt * u.provisions;
            lines.push(`• ${u.label}: [b]${formatNumber(cnt)}[/b] (${formatNumber(prov)} prowiantu)`);
        }

        if (s.reportIncludeVillageList) {
            const list = agg.villages
                .filter((v) => (!s.reportOnlyFullPacks || v.isFullPack) && v.totalProvisions > 0)
                .sort((a, b) => b.totalProvisions - a.totalProvisions);

            if (list.length > 0) {
                lines.push('');
                lines.push('[b]3. Zestawienie wiosek:[/b]');
                for (const v of list) {
                    const unitParts = DEF_UNITS
                        .filter((u) => s.selectedUnits[u.key] && (v.units[u.key] || 0) > 0)
                        .map((u) => `${u.short}: ${formatNumber(v.units[u.key])}`);
                    lines.push(`• [village]${v.coords}[/village] ${v.name} — [b]${formatNumber(v.totalProvisions)}[/b] prow. (${formatDecimal(v.packRatio)} paczki) [${unitParts.join(', ')}]`);
                }
            }
        }

        return lines.join('\n');
    }

    function injectStyles() {
        if (document.getElementById('tw2-defowiec-styles')) return;

        const style = document.createElement('style');
        style.id = 'tw2-defowiec-styles';
        style.textContent = `
            
            #tw2-def-launcher {
                position: absolute;
                bottom: 0px;
                left: 0px;
                width: 90px;
                z-index: 10;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                cursor: grab;
                touch-action: none;
                user-select: none;
                padding: 4px 2px;
                transition: transform 0.15s ease, filter 0.15s ease;
            }

            #tw2-def-launcher:active { cursor: grabbing; }

            #tw2-def-launcher:hover {
                transform: scale(1.04);
                filter: brightness(1.1);
            }

            #tw2-def-launcher .tw2-def-orb {
                position: relative;
                width: 54px;
                height: 54px;
                border-radius: 50%;
                background: radial-gradient(circle at 30% 30%, #3d5a73, #17232e 75%);
                border: 2px solid #c6a45e;
                box-shadow: 0 3px 10px rgba(0, 0, 0, 0.75), inset 0 0 8px rgba(198, 164, 94, 0.45);
                display: flex;
                align-items: center;
                justify-content: center;
                color: #f4e6c3;
                font-weight: 700;
                font-size: 13px;
                letter-spacing: 0.5px;
                text-shadow: 0 1px 2px #000;
            }

            #tw2-def-launcher .tw2-def-icon-image {
                display: block;
                width: 100%;
                height: 100%;
                object-fit: cover;
                border-radius: 50%;
            }

            #tw2-def-launcher.is-active .tw2-def-orb {
                border-color: #f3d285;
                box-shadow: 0 0 14px rgba(243, 210, 133, 0.75), inset 0 0 10px rgba(243, 210, 133, 0.5);
            }

            #tw2-def-launcher .tw2-def-badge {
                position: absolute;
                bottom: -4px;
                right: -6px;
                min-width: 22px;
                height: 18px;
                padding: 0 5px;
                border-radius: 9px;
                background: #1f6f43;
                border: 1px solid #d7b872;
                color: #fff;
                font-size: 10px;
                font-weight: 700;
                line-height: 16px;
                text-align: center;
                box-shadow: 0 1px 4px rgba(0,0,0,0.7);
            }

            #tw2-def-launcher .tw2-def-label {
                margin-top: 3px;
                padding: 1px 6px;
                border-radius: 3px;
                background: rgba(16, 22, 28, 0.86);
                border: 1px solid rgba(198, 164, 94, 0.5);
                color: #f2dfb3;
                font-size: 10px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.4px;
                text-shadow: 0 1px 1px #000;
            }

            
            #tw2-def-window {
                position: fixed;
                top: 90px;
                left: 110px;
                width: 780px;
                max-width: calc(100vw - 130px);
                max-height: calc(100vh - 120px);
                z-index: 1200;
                display: none;
                flex-direction: column;
                background: linear-gradient(180deg, #27221c 0%, #1b1814 100%);
                border: 2px solid #9c7c44;
                border-radius: 6px;
                box-shadow: 0 12px 35px rgba(0, 0, 0, 0.85);
                color: #eadcc5;
                font-family: "Trebuchet MS", Arial, sans-serif;
                font-size: 12px;
                overflow: hidden;
            }

            #tw2-def-window::before {
                content: "";
                position: absolute;
                inset: 0;
                z-index: 0;
                pointer-events: none;
                background-image: url("https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/peepeedef.jpeg");
                background-repeat: no-repeat;
                background-position: center center;
                background-size: min(68%, 520px) auto;
                opacity: 0.25;
            }

            #tw2-def-window > * {
                position: relative;
                z-index: 1;
            }

            #tw2-def-window.is-open {
                display: flex;
            }

            #tw2-def-window .tw2-def-header {
                cursor: grab;
                user-select: none;
                touch-action: none;
            }

            #tw2-def-window .tw2-def-header:active { cursor: grabbing; }
            #tw2-def-window .tw2-def-header button { cursor: pointer; }

            .tw2-def-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 8px 12px;
                background: linear-gradient(180deg, #4b3921 0%, #312516 100%);
                border-bottom: 1px solid #9c7c44;
            }

            .tw2-def-title {
                display: flex;
                align-items: center;
                gap: 8px;
                font-size: 14px;
                font-weight: 700;
                color: #f7e4bc;
                text-shadow: 0 1px 2px #000;
            }

            .tw2-def-header-actions {
                display: flex;
                align-items: center;
                gap: 6px;
            }

            .tw2-def-btn {
                padding: 4px 10px;
                border-radius: 4px;
                border: 1px solid #a9864a;
                background: linear-gradient(180deg, #5c4627 0%, #3d2e19 100%);
                color: #f7e6c4;
                font-size: 11px;
                font-weight: 700;
                cursor: pointer;
                transition: filter 0.12s ease;
            }

            .tw2-def-btn:hover {
                filter: brightness(1.15);
            }

            .tw2-def-btn-green {
                border-color: #5ca672;
                background: linear-gradient(180deg, #2f7a49 0%, #1f5532 100%);
            }

            .tw2-def-btn-close {
                border-color: #a8544a;
                background: linear-gradient(180deg, #7c2e25 0%, #541d17 100%);
                padding: 4px 9px;
            }

            
            .tw2-def-tabs {
                display: flex;
                background: #171410;
                border-bottom: 1px solid #6d5630;
                padding: 0 10px;
                gap: 4px;
            }

            .tw2-def-tab {
                padding: 8px 14px;
                margin-top: 4px;
                border: 1px solid transparent;
                border-bottom: none;
                border-radius: 4px 4px 0 0;
                background: #241f19;
                color: #bfa984;
                font-weight: 700;
                font-size: 12px;
                cursor: pointer;
            }

            .tw2-def-tab:hover {
                color: #f5e5c6;
                background: #2f2820;
            }

            .tw2-def-tab.is-active {
                background: #2b241c;
                color: #ffd98e;
                border-color: #8b6d3b;
            }

            .tw2-def-main {
                display: flex;
                flex-direction: column;
                min-height: 0;
                flex: 1;
            }

            .tw2-def-body {
                padding: 12px;
                overflow-y: auto;
                flex: 1;
            }

            .tw2-def-panel {
                display: none;
            }

            .tw2-def-panel.is-active {
                display: block;
            }

            .tw2-def-cards {
                display: grid;
                grid-template-columns: repeat(4, 1fr);
                gap: 8px;
                margin-bottom: 12px;
            }

            .tw2-def-card {
                background: rgba(255, 255, 255, 0.04);
                border: 1px solid #5c492a;
                border-radius: 4px;
                padding: 8px 10px;
            }

            .tw2-def-card-label {
                font-size: 10px;
                color: #bba887;
                text-transform: uppercase;
                margin-bottom: 4px;
            }

            .tw2-def-card-value {
                font-size: 16px;
                font-weight: 700;
                color: #ffe09e;
            }

            .tw2-def-card-sub {
                font-size: 10px;
                color: #9e8e72;
                margin-top: 2px;
            }

            .tw2-def-section {
                background: rgba(0, 0, 0, 0.24);
                border: 1px solid #524126;
                border-radius: 4px;
                padding: 10px;
                margin-bottom: 10px;
            }

            .tw2-def-section-title {
                font-size: 12px;
                font-weight: 700;
                color: #f3d28c;
                margin-bottom: 8px;
                border-bottom: 1px solid rgba(156, 124, 68, 0.35);
                padding-bottom: 4px;
            }

            .tw2-def-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 11px;
            }

            .tw2-def-table th,
            .tw2-def-table td {
                padding: 5px 6px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                text-align: right;
            }

            .tw2-def-table th:first-child,
            .tw2-def-table td:first-child {
                text-align: left;
            }

            .tw2-def-table th {
                color: #d9be8c;
                background: rgba(255, 255, 255, 0.04);
                font-weight: 700;
            }

            .tw2-def-table tr:hover td {
                background: rgba(255, 224, 158, 0.05);
            }

            .tw2-def-pack-ok {
                color: #7ee29a;
                font-weight: 700;
            }

            .tw2-def-pack-low {
                color: #d7b988;
            }

            .tw2-def-grid-2 {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 10px;
            }

            .tw2-def-field {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                margin-bottom: 6px;
            }

            .tw2-def-checkbox {
                display: flex;
                align-items: center;
                gap: 6px;
                margin-bottom: 5px;
                cursor: pointer;
            }

            .tw2-def-input,
            .tw2-def-select,
            .tw2-def-textarea {
                background: #14110e;
                border: 1px solid #6e5732;
                border-radius: 3px;
                color: #f3e6cf;
                padding: 4px 6px;
                font-size: 11px;
            }

            .tw2-def-input-num {
                width: 85px;
                text-align: right;
            }

            .tw2-def-textarea {
                width: 100%;
                min-height: 110px;
                font-family: Consolas, monospace;
                resize: vertical;
                box-sizing: border-box;
            }

            .tw2-def-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                margin-bottom: 8px;
            }

            .tw2-def-authors-intro {
                margin-bottom: 14px;
                padding: 12px;
                background: rgba(0, 0, 0, 0.24);
                border: 1px solid #524126;
                border-radius: 4px;
                color: #f3d28c;
                font-size: 14px;
                font-weight: 700;
                line-height: 1.6;
            }

            .tw2-def-author-list {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 12px;
            }

            .tw2-def-author-card {
                display: flex;
                align-items: center;
                gap: 12px;
                min-width: 0;
                padding: 12px;
                background: rgba(255, 255, 255, 0.04);
                border: 1px solid #5c492a;
                border-radius: 4px;
            }

            .tw2-def-author-avatar {
                display: block;
                flex: 0 0 96px;
                width: 96px;
                height: 96px;
                object-fit: cover;
                object-position: center;
                border: 1px solid #9c7c44;
                border-radius: 50%;
                background: #171410;
            }

            .tw2-def-author-avatar-empty {
                border-style: dashed;
                background: rgba(255, 255, 255, 0.025);
            }

            @media (max-width: 560px) {
                .tw2-def-author-list {
                    grid-template-columns: minmax(0, 1fr);
                }
            }

            .tw2-def-author-info {
                min-width: 0;
                color: #eadcc5;
                line-height: 1.5;
            }

            .tw2-def-author-role {
                margin-bottom: 4px;
                color: #bba887;
                font-size: 10px;
                font-weight: 700;
                text-transform: uppercase;
            }

            .tw2-def-author-name {
                color: #ffe09e;
                font-size: 14px;
                font-weight: 700;
                overflow-wrap: anywhere;
            }

            .tw2-def-alert {
                padding: 8px 10px;
                border-radius: 4px;
                background: rgba(168, 84, 74, 0.25);
                border: 1px solid #a8544a;
                color: #ffd3cd;
                margin-bottom: 10px;
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    function getMountContainer() {
        return document.getElementById('wrapper') || document.body || document.documentElement;
    }

    function buildInterface() {
        injectStyles();

        const container = getMountContainer();
        if (!container) return false;

        let launcher = document.getElementById('tw2-def-launcher');
        if (!launcher) {
            launcher = document.createElement('div');
            launcher.id = 'tw2-def-launcher';
            launcher.title = 'peepeedef — Kliknij, aby otworzyć podsumowanie wojsk obronnych';
            launcher.innerHTML = `
                <div class="tw2-def-orb">
                    <img class="tw2-def-icon-image" src="${PEEPEEDEFOWIEC_ICON_URL}" alt="peepeedef">
                    <span class="tw2-def-badge" id="tw2-def-badge">0</span>
                </div>
                <div class="tw2-def-label">peepeedef</div>
            `;
            let dragState = null;
            let suppressClick = false;
            launcher.addEventListener('pointerdown', (event) => {
                if (event.button !== 0) return;
                const rect = launcher.getBoundingClientRect();
                dragState = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: false };
                launcher.setPointerCapture?.(event.pointerId);
            });
            launcher.addEventListener('pointermove', (event) => {
                if (!dragState) return;
                const dx = event.clientX - dragState.x;
                const dy = event.clientY - dragState.y;
                if (!dragState.moved && Math.hypot(dx, dy) < 5) return;
                dragState.moved = true;
                suppressClick = true;
                launcher.style.position = 'fixed';
                launcher.style.left = `${Math.max(0, Math.min(window.innerWidth - launcher.offsetWidth, dragState.left + dx))}px`;
                launcher.style.top = `${Math.max(0, Math.min(window.innerHeight - launcher.offsetHeight, dragState.top + dy))}px`;
                launcher.style.right = 'auto';
                launcher.style.bottom = 'auto';
            });
            const finishDrag = () => { dragState = null; };
            launcher.addEventListener('pointerup', finishDrag);
            launcher.addEventListener('pointercancel', finishDrag);
            launcher.addEventListener('click', (event) => {
                if (suppressClick) { suppressClick = false; event.preventDefault(); event.stopPropagation(); return; }
                toggleWindow();
            });
            container.appendChild(launcher);
        } else if (launcher.parentElement !== container && document.getElementById('wrapper')) {
            document.getElementById('wrapper').appendChild(launcher);
        }

        state.ui.launcher = launcher;
        state.ui.statusBadge = launcher.querySelector('#tw2-def-badge');

        let win = document.getElementById('tw2-def-window');
        if (!win) {
            win = document.createElement('section');
            win.id = 'tw2-def-window';
            win.className = '';
            win.innerHTML = `
                <header class="tw2-def-header">
                    <div class="tw2-def-title">
                        <span>🛡️ Peepeedef - defensywa all in one</span>
                    </div>
                    <div class="tw2-def-header-actions">
                        <button type="button" class="tw2-def-btn tw2-def-btn-green" id="tw2-def-refresh-btn">Pełny skan</button>
                        <button type="button" class="tw2-def-btn tw2-def-btn-close" id="tw2-def-close-btn">✕</button>
                    </div>
                </header>
                <div class="tw2-def-main">
                <div class="tw2-def-tabs">
                    <button type="button" class="tw2-def-tab tab" data-tab="summary">Podsumowanie</button>
                    <button type="button" class="tw2-def-tab tab" data-tab="villages">Paczki Def</button>
                    <button type="button" class="tw2-def-tab tab" data-tab="wojo">Koszary</button>
                    <button type="button" class="tw2-def-tab tab" data-tab="academy">Akademia</button>
                    <button type="button" class="tw2-def-tab tab" data-tab="settings">Ustawienia</button>
                    <button type="button" class="tw2-def-tab tab" data-tab="authors">Autorzy</button>
                    <button type="button" class="tw2-def-tab tab" data-tab="report">Raport</button>
                    <button type="button" class="tw2-def-tab tab" data-tab="discord">Discord DEF</button>
                </div>
                <div class="tw2-def-body">
                    <div class="tw2-def-panel" data-panel="summary"></div>
                    <div class="tw2-def-panel" data-panel="villages"></div>
                    <div class="tw2-def-panel" data-panel="wojo"></div>
                    <div class="tw2-def-panel" data-panel="academy"></div>
                    <div class="tw2-def-panel" data-panel="settings"></div>
                    <div class="tw2-def-panel" data-panel="authors"></div>
                    <div class="tw2-def-panel" data-panel="report"></div>
                    <div class="tw2-def-panel" data-panel="discord"></div>
                </div>
                </div>
            `;

            (document.body || document.documentElement).appendChild(win);

            win.querySelector('#tw2-def-refresh-btn').addEventListener('click', () => {
                runScan(false);
            });

            win.querySelector('#tw2-def-close-btn').addEventListener('click', () => {
                setWindowOpen(false);
            });

            win.querySelectorAll('.tw2-def-tab').forEach((btn) => {
                btn.addEventListener('click', () => {
                    switchTab(btn.getAttribute('data-tab'));
                });
            });
        }

        // Przywróć ostatnią pozycję okna i umożliw przeciąganie za nagłówek.
        restoreWindowPosition(win);
        if (!win.dataset.dragBound) {
            const header = win.querySelector('.tw2-def-header');
            if (header) {
                let drag = null;
                header.addEventListener('pointerdown', (event) => {
                    if (event.button !== 0 || event.target.closest('button, a, input, select, textarea')) return;
                    const rect = win.getBoundingClientRect();
                    drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top };
                    header.setPointerCapture?.(event.pointerId);
                    event.preventDefault();
                });
                header.addEventListener('pointermove', (event) => {
                    if (!drag || event.pointerId !== drag.pointerId) return;
                    const left = Math.max(0, Math.min(window.innerWidth - win.offsetWidth, drag.left + event.clientX - drag.startX));
                    const top = Math.max(0, Math.min(window.innerHeight - Math.min(win.offsetHeight, window.innerHeight), drag.top + event.clientY - drag.startY));
                    win.style.left = `${left}px`;
                    win.style.top = `${top}px`;
                    win.style.right = 'auto';
                    win.style.bottom = 'auto';
                });
                const finishWindowDrag = (event) => {
                    if (!drag || (event && event.pointerId !== drag.pointerId)) return;
                    drag = null;
                    saveWindowPosition(win);
                };
                header.addEventListener('pointerup', finishWindowDrag);
                header.addEventListener('pointercancel', finishWindowDrag);
            }
            win.dataset.dragBound = '1';
        }

        state.ui.window = win;
        state.ui.tabs = {
            summary: win.querySelector('[data-tab="summary"]'),
            villages: win.querySelector('[data-tab="villages"]'),
            wojo: win.querySelector('[data-tab="wojo"]'),
            academy: win.querySelector('[data-tab="academy"]'),
            settings: win.querySelector('[data-tab="settings"]'),
            authors: win.querySelector('[data-tab="authors"]'),
            report: win.querySelector('[data-tab="report"]'),
            discord: win.querySelector('[data-tab="discord"]')
        };
        state.ui.panels = {
            summary: win.querySelector('[data-panel="summary"]'),
            villages: win.querySelector('[data-panel="villages"]'),
            wojo: win.querySelector('[data-panel="wojo"]'),
            academy: win.querySelector('[data-panel="academy"]'),
            settings: win.querySelector('[data-panel="settings"]'),
            authors: win.querySelector('[data-panel="authors"]'),
            report: win.querySelector('[data-panel="report"]'),
            discord: win.querySelector('[data-panel="discord"]')
        };

        switchTab(state.activeTab, false);
        return true;
    }

    function restoreWindowPosition(win) {
        try {
            const saved = JSON.parse(localStorage.getItem(WINDOW_POSITION_KEY) || 'null');
            if (!saved || !Number.isFinite(saved.left) || !Number.isFinite(saved.top)) return;
            const left = Math.max(0, Math.min(window.innerWidth - win.offsetWidth, saved.left));
            const top = Math.max(0, Math.min(window.innerHeight - Math.min(win.offsetHeight, window.innerHeight), saved.top));
            win.style.left = `${left}px`;
            win.style.top = `${top}px`;
            win.style.right = 'auto';
            win.style.bottom = 'auto';
        } catch (e) { /* brak lub uszkodzone zapisane ustawienie */ }
    }

    function saveWindowPosition(win) {
        try {
            const rect = win.getBoundingClientRect();
            localStorage.setItem(WINDOW_POSITION_KEY, JSON.stringify({
                left: Math.round(rect.left),
                top: Math.round(rect.top)
            }));
        } catch (e) { /* pamięć przeglądarki może być niedostępna */ }
    }

    function setWindowOpen(open) {
        state.isOpen = Boolean(open);
        if (!state.ui.window) {
            buildInterface();
        }
        if (state.ui.window) {
            state.ui.window.classList.toggle('is-open', state.isOpen);
        }
        if (state.ui.launcher) {
            state.ui.launcher.classList.toggle('is-active', state.isOpen);
        }
        if (state.isOpen) {
            runScan(false);
        }
    }

    function toggleWindow() {
        setWindowOpen(!state.isOpen);
    }

    function switchTab(tabKey, shouldRender = true) {
        if (!['summary', 'villages', 'wojo', 'academy', 'settings', 'authors', 'report', 'discord'].includes(tabKey)) {
            tabKey = 'summary';
        }
        saveActiveTab(tabKey);

        Object.entries(state.ui.tabs).forEach(([key, el]) => {
            if (el) { el.classList.toggle('is-active', key === tabKey); el.classList.toggle('tab-active', key === tabKey); }
        });
        Object.entries(state.ui.panels).forEach(([key, el]) => {
            if (el) { el.classList.toggle('is-active', key === tabKey); el.classList.toggle('tab-active', key === tabKey); }
        });

        if (shouldRender) {
            renderAll();
        }
    }

    function updateLauncherBadge() {
        if (!state.ui.statusBadge) return;
        if (!state.lastScan) {
            state.ui.statusBadge.textContent = '0';
            return;
        }
        const agg = getAggregatedReport();
        state.ui.statusBadge.textContent = String(agg.fullPacksCount);
    }

    function renderAll() {
        if (!state.ui.window) return;
        const agg = getAggregatedReport();
        renderSummaryPanel(agg);
        renderVillagesPanel(agg);
        renderWojoPanel(agg);
        renderAcademyPanel(agg);
        renderSettingsPanel();
        renderAuthorsPanel();
        renderReportPanel(agg);
        renderDiscordPanel();
        updateLauncherBadge();
    }

    function renderSummaryPanel(agg) {
        const panel = state.ui.panels.summary;
        if (!panel) return;

        const s = state.settings;
        const scanTime = state.lastScan?.timestamp
            ? state.lastScan.timestamp.toLocaleTimeString('pl-PL')
            : 'brak danych';


        const unitRows = DEF_UNITS.filter((u) => s.selectedUnits[u.key]).map((u) => {
            const count = agg.totals[u.key] || 0;
            const prov = count * u.provisions;
            const share = agg.totalProvisions > 0 ? (prov / agg.totalProvisions) * 100 : 0;
            return `
                <tr>
                    <td>${escapeHtml(u.label)}</td>
                    <td>${formatNumber(count)}</td>
                    <td>${formatNumber(prov)}</td>
                    <td>${formatDecimal(share, 1)}%</td>
                </tr>
            `;
        }).join('');

        panel.innerHTML = `
            ${state.scanError ? `<div class="tw2-def-alert">${escapeHtml(state.scanError)}</div>` : ''}

            <div class="tw2-def-section">
                <div class="tw2-def-section-title">Wielkość paczki DEF</div>
                <div class="tw2-def-toolbar">
                    <label for="tw2-def-pack-size-summary">Prowiant w jednej paczce:</label>
                    <input type="number" class="tw2-def-input tw2-def-input-num" id="tw2-def-pack-size-summary" min="1" step="1" value="${Math.max(1, Number(s.packProvisions) || 300)}">
                    <button type="button" class="tw2-def-btn tw2-def-btn-green" id="tw2-def-save-pack-size">Zapisz wielkość paczki</button>
                    <span id="tw2-def-pack-size-status"></span>
                </div>
            </div>

            <div class="tw2-def-cards">
                <div class="tw2-def-card">
                    <div class="tw2-def-card-label">Łączny prowiant DEF</div>
                    <div class="tw2-def-card-value">${formatNumber(agg.totalProvisions)}</div>
                    <div class="tw2-def-card-sub">Jednostek: ${formatNumber(agg.totalUnits)}</div>
                </div>
                <div class="tw2-def-card">
                    <div class="tw2-def-card-label">Możliwe Paczki DEF</div>
                    <div class="tw2-def-card-value">${formatDecimal(agg.totalEquivalentPacks)}</div>
                    <div class="tw2-def-card-sub">Ekwiwalent: ${formatDecimal(agg.totalEquivalentPacks)} paczek</div>
                </div>
                <div class="tw2-def-card">
                    <div class="tw2-def-card-label">Pełne paczki DEF</div>
                    <div class="tw2-def-card-value">${agg.fullPacksCount}</div>
                    <div class="tw2-def-card-sub">Próg: ${Math.round(s.minPackRatio * 100)}% wielkości paczki</div>
                </div>
                <div class="tw2-def-card">
                    <div class="tw2-def-card-label">Przeskanowane wioski</div>
                    <div class="tw2-def-card-value">${agg.villages.length}</div>
                    <div class="tw2-def-card-sub">Ostatni skan: ${escapeHtml(scanTime)}</div>
                </div>
            </div>

            <div class="tw2-def-section">
                <div class="tw2-def-section-title">Podział jednostek defensywnych</div>
                <table class="tw2-def-table">
                    <thead>
                        <tr>
                            <th>Jednostka</th>
                            <th>Liczba</th>
                            <th>Prowiant</th>
                            <th>Udział w DEF</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${unitRows || '<tr><td colspan="4">Brak wybranych jednostek w ustawieniach.</td></tr>'}
                    </tbody>
                </table>
            </div>


        `;

        const packInput = panel.querySelector('#tw2-def-pack-size-summary');
        const packSaveBtn = panel.querySelector('#tw2-def-save-pack-size');
        if (packSaveBtn && packInput) {
            packSaveBtn.addEventListener('click', () => {
                const value = Math.max(1, Math.round(Number(packInput.value) || 300));
                state.settings.packProvisions = value;
                saveSettings();
                renderAll();
                const status = panel.querySelector('#tw2-def-pack-size-status');
                if (status) status.textContent = 'Zapisano';
            });
        }

        const copyBtn = panel.querySelector('#tw2-def-copy-bbcode');
        const copyStatus = panel.querySelector('#tw2-def-copy-status');
        const box = panel.querySelector('#tw2-def-bbcode-box');

        if (copyBtn && box) {
            copyBtn.addEventListener('click', async () => {
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        await navigator.clipboard.writeText(box.value);
                    } else {
                        box.select();
                        document.execCommand('copy');
                    }
                    if (copyStatus) copyStatus.textContent = 'Skopiowano!';
                } catch (e) {
                    box.select();
                    document.execCommand('copy');
                    if (copyStatus) copyStatus.textContent = 'Skopiowano!';
                }
                setTimeout(() => {
                    if (copyStatus) copyStatus.textContent = '';
                }, 2000);
            });
        }
    }

    function renderAuthorsPanel() {
        const panel = state.ui.panels.authors;
        if (!panel) return;
        panel.innerHTML = `
            <div class="tw2-def-authors-intro">
                <div>Skrypt ten powstał z nudów takich, że aż zęby bolą</div>
                <div>Narzędzie, którego nikt nie chce, o które nikt nie prosił i nikt nie potrzebuje</div>
            </div>
            <div class="tw2-def-author-list">
                <div class="tw2-def-author-card">
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/Cody_Milfield_Noirhacker_avatar.png" alt="Cody Milfield" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Autor</div><div class="tw2-def-author-name">Cody Milfield</div></div>
                </div>
                <div class="tw2-def-author-card">
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/patodevelopano.png" alt="Patodewelopa" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Kodziarz</div><div class="tw2-def-author-name">Patodewelopa</div></div>
                </div>
                <div class="tw2-def-author-card">
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/jamnikniskopodlogowy.png" alt="Jamnik NISKOpodłogowy" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Korektor</div><div class="tw2-def-author-name">Jamnik NISKOpodłogowy</div></div>
                </div>
                <div class="tw2-def-author-card">
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/avatar.png" alt="Alternate" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Pomysłodawca</div><div class="tw2-def-author-name">Alternate</div></div>
                </div>
                <div class="tw2-def-author-card">
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/pepgustaviola.png" alt="Pep Gustaviola" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Patron Mentalny</div><div class="tw2-def-author-name">Pep Gustaviola</div></div>
                </div>
                <div class="tw2-def-author-card">
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/proudski.png" alt="Dawajcynk" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Patron Taktyczno-Dydaktyczny</div><div class="tw2-def-author-name">Dawajcynk</div></div>
                </div>
                <div class="tw2-def-author-card">
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/jarkret.png" alt="Jaroslav Krtek" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Patron Krytyczno-Kretyczny</div><div class="tw2-def-author-name">Jaroslav Krtek</div></div>
                </div>
                <div class="tw2-def-author-card">
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/The_Coryntian.jpg" alt="Coryntian Daweajański" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Fundator-Filantrop</div><div class="tw2-def-author-name">Coryntian Daweajański</div></div>
                </div>
                <div class="tw2-def-author-card">
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/geppetto.jpg" alt="Geppetto el Gipito" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Starszy Specjalista Sztabowy</div><div class="tw2-def-author-name">Geppetto el Gipito</div></div>
                </div>
                <div class="tw2-def-author-card">
                    <div class="tw2-def-author-avatar tw2-def-author-avatar-empty" aria-hidden="true"></div>
                    <img class="tw2-def-author-avatar" src="https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/images/wolnyetat.jpg" alt="Wolny Farmer" loading="lazy" decoding="async">
                    <div class="tw2-def-author-info"><div class="tw2-def-author-role">Koordynator Sekcji Jebania</div><div class="tw2-def-author-name">Wolny Farmer</div></div>
                </div>
            </div>
        `;
    }

    function renderReportPanel(agg) {
        const panel = state.ui.panels.report;
        if (!panel) return;
        const bbcode = generateBBCodeReport(agg);
        panel.innerHTML = `
            <div class="tw2-def-section">
                <div class="tw2-def-section-title">Raport BBCode na forum plemienia</div>
                <div class="tw2-def-toolbar">
                    <button type="button" class="tw2-def-btn tw2-def-btn-green" id="tw2-def-copy-bbcode">Kopiuj raport do schowka</button>
                    <span id="tw2-def-copy-status" style="color:#8ee5a6;font-weight:700"></span>
                </div>
                <textarea class="tw2-def-textarea" id="tw2-def-bbcode-box" readonly>${escapeHtml(bbcode)}</textarea>
            </div>`;
        const button = panel.querySelector('#tw2-def-copy-bbcode');
        const box = panel.querySelector('#tw2-def-bbcode-box');
        const status = panel.querySelector('#tw2-def-copy-status');
        if (button && box) button.addEventListener('click', async () => {
            try {
                if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(box.value);
                else { box.select(); document.execCommand('copy'); }
                if (status) status.textContent = 'Skopiowano!';
            } catch (e) { box.select(); document.execCommand('copy'); if (status) status.textContent = 'Skopiowano!'; }
        });
    }

    function renderVillagesPanel(agg) {
        const panel = state.ui.panels.villages;
        if (!panel) return;

        const s = state.settings;
        const query = (s.villageFilter || '').trim().toLowerCase();

        let list = agg.villages.filter((v) => {
            if (s.onlyDefVillages && v.offProvisions > v.totalProvisions * 0.25) {
                return false;
            }
            if (!query) return true;
            return v.name.toLowerCase().includes(query) || v.coords.includes(query);
        });

        list.sort((a, b) => {
            if (s.sortBy === 'name_asc') return a.name.localeCompare(b.name, 'pl');
            if (s.sortBy === 'provisions_asc') return a.totalProvisions - b.totalProvisions;
            if (s.sortBy === 'time_desc') return b.buildTimeSeconds - a.buildTimeSeconds;
            return b.totalProvisions - a.totalProvisions;
        });

        const rows = list.map((v) => `
            <tr>
                <td><strong>${escapeHtml(v.name)}</strong> (${escapeHtml(v.coords)})</td>
                <td>${formatNumber(v.units.spear)}</td>
                <td>${formatNumber(v.units.sword)}</td>
                <td>${formatNumber(v.units.archer)}</td>
                <td>${formatNumber(v.units.heavy_cavalry)}</td>
                <td>${formatNumber(v.units.trebuchet)}</td>
                <td>${formatNumber(v.units.catapult)}</td>
                <td><strong>${formatNumber(v.totalProvisions)}</strong></td>
                <td class="${v.isFullPack ? 'tw2-def-pack-ok' : 'tw2-def-pack-low'}">${formatDecimal(v.packRatio)}</td>
            </tr>
        `).join('');

        panel.innerHTML = `
            <div class="tw2-def-toolbar">
                <button type="button" class="tw2-def-btn tw2-def-btn-green" data-refresh-section="villages">Odśwież Paczki Def</button>
                <input type="text" class="tw2-def-input" id="tw2-def-v-filter" placeholder="Szukaj nazwy lub kordów..." value="${escapeHtml(s.villageFilter)}">
                <span class="tw2-def-muted">Wynik: ${list.length} / ${agg.villages.length} wiosek</span>
                <select class="tw2-def-select" id="tw2-def-v-sort">
                    <option value="provisions_desc" ${s.sortBy === 'provisions_desc' ? 'selected' : ''}>Prowiant DEF (malejąco)</option>
                    <option value="provisions_asc" ${s.sortBy === 'provisions_asc' ? 'selected' : ''}>Prowiant DEF (rosnąco)</option>

                    <option value="name_asc" ${s.sortBy === 'name_asc' ? 'selected' : ''}>Nazwa wioski (A-Z)</option>
                </select>
                <label class="tw2-def-checkbox" style="margin: 0;">
                    <input type="checkbox" id="tw2-def-v-onlydef" ${s.onlyDefVillages ? 'checked' : ''}>
                    <span>Tylko wioski DEF</span>
                </label>
            </div>

            ${state.scanError ? `<div class="tw2-def-section" style="margin-bottom: 8px;">${escapeHtml(state.scanError)}</div>` : ''}
            <div class="tw2-def-section" style="padding: 0; overflow-x: auto;">
                <table class="tw2-def-table">
                    <thead>
                        <tr>
                            <th>Wioska</th>
                            <th>Pik</th>
                            <th>Miecz</th>
                            <th>Łuk</th>
                            <th>CK</th>
                            <th>Treb</th>
                            <th>Katapulty</th>
                            <th>Prowiant</th>
                            <th>Paczka</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows || '<tr><td colspan="9">Brak wiosek spełniających kryteria.</td></tr>'}
                    </tbody>
                </table>
            </div>
        `;

        bindSectionRefresh(panel, 'villages', 'Paczki Def');
        const filterInput = panel.querySelector('#tw2-def-v-filter');
        const sortSelect = panel.querySelector('#tw2-def-v-sort');
        const onlyDefChk = panel.querySelector('#tw2-def-v-onlydef');

        if (filterInput) {
            filterInput.addEventListener('input', (e) => {
                state.settings.villageFilter = e.target.value;
                saveSettings();
                renderVillagesPanel(getAggregatedReport());
            });
        }
        if (sortSelect) {
            sortSelect.addEventListener('change', (e) => {
                state.settings.sortBy = e.target.value;
                saveSettings();
                renderVillagesPanel(getAggregatedReport());
            });
        }
        if (onlyDefChk) {
            onlyDefChk.addEventListener('change', (e) => {
                state.settings.onlyDefVillages = e.target.checked;
                saveSettings();
                renderVillagesPanel(getAggregatedReport());
            });
        }
    }

    function renderWojoPanel(agg) {
        const panel = state.ui.panels.wojo;
        if (!panel) return;

        const villages = [...(agg?.villages || [])].sort((a, b) =>
            String(a.name || '').localeCompare(String(b.name || ''), 'pl', { sensitivity: 'base', numeric: true })
        );
        const unitHeaders = WOJO_UNITS.map((unit) => {
            const title = `${unit.label}\nKoszt: drewno ${formatNumber(unit.wood)}, glina ${formatNumber(unit.clay)}, żelazo ${formatNumber(unit.iron)}, prowiant ${formatNumber(unit.food)}`;
            return `<th title="${escapeHtml(title)}">${escapeHtml(unit.label)}</th>`;
        }).join('');

        const rows = villages.map((v) => {
            const r = v.resources || {};
            const valuesKnown = [r.wood, r.clay, r.iron, v.freeProvisions].every((n) => n !== null && n !== undefined && Number.isFinite(Number(n)));
            const unitCells = WOJO_UNITS.map((unit) => {
                if (!valuesKnown) return '<td class="tw2-def-muted" title="Brak pełnych danych o zasobach">—</td>';
                const maxByResources = Math.min(
                    Math.floor(Number(r.wood) / unit.wood),
                    Math.floor(Number(r.clay) / unit.clay),
                    Math.floor(Number(r.iron) / unit.iron),
                    Math.floor(Number(v.freeProvisions) / unit.food)
                );
                return `<td><strong>${formatNumber(Math.max(0, maxByResources))}</strong></td>`;
            }).join('');
            const packSize = Math.max(1, Number(state.settings.packProvisions) || 300);
            const trainingPacks = v.freeProvisions === null || v.freeProvisions === undefined
                ? '—' : formatNumber(Math.floor(Number(v.freeProvisions) / packSize));
            return `<tr><td><strong>${escapeHtml(v.name)}</strong> <span class="tw2-def-muted">(${escapeHtml(v.coords)})</span></td>${unitCells}<td><strong>${trainingPacks}</strong></td></tr>`;
        }).join('');

        panel.innerHTML = `
            <div class="tw2-def-toolbar"><button type="button" class="tw2-def-btn tw2-def-btn-green" data-refresh-section="wojo">Odśwież Koszary</button></div>
            <div class="tw2-def-section">
                <div class="tw2-def-section-title">Możliwa rekrutacja — stan na moment ostatniego skanowania</div>
                <div class="tw2-def-muted" style="margin-bottom:8px;">Każda kolumna pokazuje maksymalną liczbę danego rodzaju jednostek, obliczoną niezależnie z aktualnego drewna, gliny, żelaza i wolnego prowiantu. Paczki do wyszkolenia oznaczają liczbę pełnych paczek wolnego prowiantu według rozmiaru ustawionego w zakładce Ustawienia. To wyłącznie podgląd — skrypt nie uruchamia rekrutacji ani nie zmienia kolejki.</div>
                <div style="overflow-x:auto;"><table class="tw2-def-table"><thead><tr><th>Wioska</th>${unitHeaders}<th>Paczki do wyszkolenia</th></tr></thead><tbody>${rows || '<tr><td colspan="8">Brak danych wiosek.</td></tr>'}</tbody></table></div>
            </div>`;
        bindSectionRefresh(panel, 'wojo', 'Koszary');
    }

    function formatAcademyWait(hours) {
        if (hours === null || hours === undefined || !Number.isFinite(hours)) return 'brak produkcji';
        if (hours <= 0) return 'Gotowe';
        const minutes = Math.ceil(hours * 60);
        const days = Math.floor(minutes / 1440);
        const h = Math.floor((minutes % 1440) / 60);
        const m = minutes % 60;
        return `${days ? `${days} d ` : ''}${h} godz. ${m} min`;
    }

    function renderAcademyPanel(agg) {
        const panel = state.ui.panels.academy;
        if (!panel) return;
        const villages = [...(agg?.villages || [])]
            .filter(v => Number(v.academyLevel) > 0)
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pl', { numeric: true }));
        const rows = villages.map(v => {
            const stock = v.resourceStock || {};
            const production = v.economyProduction || {};
            const resources = [
                { key: 'wood', label: 'Drewno', cost: COIN_RESOURCE_COST.wood, stock: stock.wood, rate: production.timberCamp },
                { key: 'clay', label: 'Glina', cost: COIN_RESOURCE_COST.clay, stock: stock.clay, rate: production.clayPit },
                { key: 'iron', label: 'Żelazo', cost: COIN_RESOURCE_COST.iron, stock: stock.iron, rate: production.ironMine }
            ];
            const times = resources.map(r => {
                if (r.stock === null || r.stock === undefined || !Number.isFinite(Number(r.stock))) return Infinity;
                const missing = Math.max(0, r.cost - Number(r.stock));
                if (missing <= 0) return 0;
                return Number(r.rate) > 0 ? missing / Number(r.rate) : Infinity;
            });
            const wait = Math.max(...times);
            return `<tr>
                <td><strong>${escapeHtml(v.name)}</strong> <span class="tw2-def-muted">(${escapeHtml(v.coords)})</span></td>
                <td>${formatNumber(v.academyLevel)}</td>
                <td>${formatNumber(stock.wood ?? 0)}</td><td>${formatNumber(stock.clay ?? 0)}</td><td>${formatNumber(stock.iron ?? 0)}</td>
                <td>${formatNumber(production.timberCamp ?? 0)}</td><td>${formatNumber(production.clayPit ?? 0)}</td><td>${formatNumber(production.ironMine ?? 0)}</td>
                <td><strong>${formatAcademyWait(wait)}</strong></td>
            </tr>`;
        }).join('');
        panel.innerHTML = `
            <div class="tw2-def-toolbar"><button type="button" class="tw2-def-btn tw2-def-btn-green" data-refresh-section="academy">Odśwież Akademię</button></div>
            <div class="tw2-def-section">
                <div class="tw2-def-section-title">Akademia — czas do zgromadzenia surowców na monetę</div>
                <div class="tw2-def-muted" style="margin-bottom:10px;">Dla każdej wioski z akademią osobno. Koszt jednej monety: 28 000 drewna, 30 000 gliny i 25 000 żelaza. Czas liczony jest od aktualnego stanu magazynu, przy stałej produkcji z poziomów budynków.</div>
                <div style="overflow-x:auto;"><table class="tw2-def-table">
                    <thead><tr><th>Wioska</th><th>Akademia</th><th>Drewno</th><th>Glina</th><th>Żelazo</th><th>Tartak/h</th><th>Kopalnia gliny/h</th><th>Huta żelaza/h</th><th>Czas do monety</th></tr></thead>
                    <tbody>${rows || '<tr><td colspan="9">Brak wiosek z akademią.</td></tr>'}</tbody>
                </table></div>
            </div>`;
        bindSectionRefresh(panel, 'academy', 'Akademia');
    }

    function renderSettingsPanel() {
        const panel = state.ui.panels.settings;
        if (!panel) return;

        const s = state.settings;

        const unitCheckboxes = DEF_UNITS.map((u) => `
            <label class="tw2-def-checkbox">
                <input type="checkbox" data-unit-key="${u.key}" ${s.selectedUnits[u.key] ? 'checked' : ''}>
                <span>${escapeHtml(u.label)} (${u.provisions} prow.)</span>
            </label>
        `).join('');

        panel.innerHTML = `
            <div class="tw2-def-grid-2">
                <div class="tw2-def-section">
                    <div class="tw2-def-section-title">Źródło danych DEF</div>
                    <div class="tw2-def-muted">Zliczane są zawsze jednostki dostępne w wiosce.</div>
                </div>

                <div class="tw2-def-section">
                    <div class="tw2-def-section-title">Uwzględniane jednostki DEF</div>
                    ${unitCheckboxes}
                </div>
            </div>

            <div class="tw2-def-toolbar" style="justify-content: flex-end; margin-top: 10px;">
                <button type="button" class="tw2-def-btn tw2-def-btn-green" id="tw2-def-save-settings">Zapisz ustawienia</button>
                <span id="tw2-def-settings-status"></span>
            </div>

            <div class="tw2-def-grid-2">
                <div class="tw2-def-section">
                    <div class="tw2-def-section-title">Parametry paczek DEF</div>
                    <div class="tw2-def-field">
                        <span>Rozmiar 1 paczki DEF (prowiant):</span>
                        <input type="number" class="tw2-def-input tw2-def-input-num" data-num="packProvisions" min="1" step="1" value="${s.packProvisions}">
                    </div>
                    <div class="tw2-def-field">
                        <span>Próg zaliczenia pełnej paczki (%):</span>
                        <input type="number" class="tw2-def-input tw2-def-input-num" data-percent="minPackRatio" min="10" max="100" step="5" value="${Math.round(s.minPackRatio * 100)}">
                    </div>
                    <div class="tw2-def-field"><span>Średni bonus koszar:</span><strong>${formatDecimal(getAggregatedReport().avgBarracksBonus, 1)}%</strong></div>
                    <div class="tw2-def-field"><span>Średnia obniżka kosztów DEF w komturii:</span><strong>${formatDecimal(getAggregatedReport().avgCommanderyBonus, 1)}%</strong></div>
                    <small>Wartości są pobierane automatycznie z poziomów budynków każdej wioski. Koszary: progi 10/20/25 poziomów. Komturia: 1% za poziom, maks. 10%.</small>
                </div>

                <div class="tw2-def-section">
                    <div class="tw2-def-section-title">Ustawienia raportu BBCode</div>
                    <div class="tw2-def-field">
                        <span>Nagłówek raportu:</span>
                        <input type="text" class="tw2-def-input" style="width: 190px;" data-text="reportTitle" value="${escapeHtml(s.reportTitle)}">
                    </div>
                    <label class="tw2-def-checkbox"><input type="checkbox" data-bool="reportIncludeVillageList" ${s.reportIncludeVillageList ? 'checked' : ''}><span>Dołącz listę wiosek do raportu</span></label>
                    <label class="tw2-def-checkbox"><input type="checkbox" data-bool="reportOnlyFullPacks" ${s.reportOnlyFullPacks ? 'checked' : ''}><span>W raporcie tylko wioski z pełną paczką</span></label>
                </div>
            </div>
        `;

        panel.querySelectorAll('[data-bool]').forEach((el) => {
            el.addEventListener('change', (e) => {
                const key = el.getAttribute('data-bool');
                state.settings[key] = e.target.checked;
                saveSettings();
                renderAll();
            });
        });

        panel.querySelectorAll('[data-unit-key]').forEach((el) => {
            el.addEventListener('change', (e) => {
                const key = el.getAttribute('data-unit-key');
                state.settings.selectedUnits[key] = e.target.checked;
                saveSettings();
                renderAll();
            });
        });

        panel.querySelectorAll('[data-num]').forEach((el) => {
            el.addEventListener('change', (e) => {
                const key = el.getAttribute('data-num');
                state.settings[key] = Number(e.target.value) || 0;
                saveSettings();
                renderAll();
            });
        });

        panel.querySelectorAll('[data-percent]').forEach((el) => {
            el.addEventListener('change', (e) => {
                const key = el.getAttribute('data-percent');
                const pct = Math.min(100, Math.max(10, Number(e.target.value) || 70));
                state.settings[key] = pct / 100;
                saveSettings();
                renderAll();
            });
        });

        panel.querySelectorAll('[data-text]').forEach((el) => {
            el.addEventListener('input', (e) => {
                const key = el.getAttribute('data-text');
                state.settings[key] = e.target.value;
                saveSettings();
                renderSummaryPanel(getAggregatedReport());
            });
        });

        const saveButton = panel.querySelector('#tw2-def-save-settings');
        if (saveButton) {
            saveButton.addEventListener('click', () => {
                saveSettings();
                const status = panel.querySelector('#tw2-def-settings-status');
                if (status) status.textContent = 'Zapisano';
            });
        }
    }


    const DISCORD_SEEN_KEY = 'tw2_defowiec_discord_seen_v1';

    function isValidDiscordWebhook(value) {
        try {
            const url = new URL(String(value || '').trim());
            return url.protocol === 'https:'
                && (url.hostname === 'discord.com' || url.hostname === 'discordapp.com')
                && /^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+\/?$/.test(url.pathname);
        } catch (e) { return false; }
    }

    function getDiscordSeenIds() {
        try {
            const value = JSON.parse(localStorage.getItem(DISCORD_SEEN_KEY) || '[]');
            return Array.isArray(value) ? value.map(String) : [];
        } catch (e) { return []; }
    }

    function saveDiscordSeenIds(ids) {
        try { localStorage.setItem(DISCORD_SEEN_KEY, JSON.stringify(ids.slice(-250))); } catch (e) { }
    }

    function sendDiscordPayload(payload, callback) {
        const webhook = String(state.settings.discordWebhookUrl || '').trim();
        if (!isValidDiscordWebhook(webhook)) {
            callback?.(false, 'Nieprawidłowy adres webhooka Discord.');
            return;
        }
        if (typeof GM_xmlhttpRequest !== 'function') {
            callback?.(false, 'Brak GM_xmlhttpRequest. Sprawdź Violentmonkey i uprawnienia skryptu.');
            return;
        }
        GM_xmlhttpRequest({
            method: 'POST',
            url: webhook,
            headers: { 'Content-Type': 'application/json' },
            data: JSON.stringify(payload),
            timeout: 15000,
            onload: (response) => {
                if (response.status >= 200 && response.status < 300) callback?.(true, 'Wysłano.');
                else callback?.(false, `Discord zwrócił HTTP ${response.status}.`);
            },
            onerror: () => callback?.(false, 'Nie udało się połączyć z Discordem.'),
            ontimeout: () => callback?.(false, 'Przekroczono czas oczekiwania na Discord.')
        });
    }

    function commandVillage(command, prefix) {
        return command?.[prefix === 'origin' ? 'originVillage' : 'targetVillage'];
    }

    function commandCoords(command, prefix) {
        const village = commandVillage(command, prefix);
        const x = village?.x ?? command?.[`${prefix}_x`];
        const y = village?.y ?? command?.[`${prefix}_y`];
        return x !== undefined && y !== undefined ? `${x}|${y}` : 'brak danych';
    }

    function commandVillageName(command, prefix) {
        const village = commandVillage(command, prefix);
        return village?.name || command?.[`${prefix}_village_name`] || 'Nieznana wioska';
    }

    function sendDiscordAttack(command) {
        const attacker = command?.originCharacter?.name || command?.origin_character_name || 'Nieznany gracz';
        const target = `${commandVillageName(command, 'target')} (${commandCoords(command, 'target')})`;
        const origin = `${commandVillageName(command, 'origin')} (${commandCoords(command, 'origin')})`;
        const seconds = Number(command?.time_completed);
        const arrival = Number.isFinite(seconds) && seconds > 0
            ? new Date(seconds * 1000).toLocaleString('pl-PL') : 'Nieznany czas';
        sendDiscordPayload({
            username: 'Peepeedef',
            allowed_mentions: { parse: [] },
            embeds: [{
                title: 'NADCHODZĄCY ATAK',
                color: 15158332,
                fields: [
                    { name: 'Atakujący', value: String(attacker).slice(0, 256), inline: true },
                    { name: 'Cel', value: target.slice(0, 256), inline: true },
                    { name: 'Źródło', value: origin.slice(0, 256), inline: true },
                    { name: 'Dotarcie', value: arrival, inline: true }
                ],
                footer: { text: `Peepeedef • ${gameWindow.location?.hostname || 'Tribal Wars 2'}` },
                timestamp: new Date().toISOString()
            }]
        });
    }

    function pollDiscordIncoming(baseline = false) {
        if (!state.settings.discordEnabled || !isValidDiscordWebhook(state.settings.discordWebhookUrl) || state.discordPollInProgress) return;
        const services = state.services || resolveGameServices();
        const character = services?.modelDataService?.getSelectedCharacter?.();
        const incoming = character?.getGlobalInfo?.()?.getCommandListModel?.()?.getIncomingCommands?.();
        const socket = services?.socketService;
        const route = services?.routeProvider?.OVERVIEW_GET_INCOMING;
        if (!socket || !route || !Array.isArray(incoming)) return;

        state.discordPollInProgress = true;
        try {
            socket.emit(route, {
                count: Math.max(25, incoming.length),
                offset: 0,
                sorting: 'time_completed',
                reverse: 0,
                groups: [],
                command_types: ['attack'],
                villages: []
            }, (data) => {
                state.discordPollInProgress = false;
                const commands = Array.isArray(data?.commands) ? data.commands : [];
                const ids = getDiscordSeenIds();
                const seen = new Set(ids);
                const fresh = [];
                for (const command of commands) {
                    if (command?.command_type && command.command_type !== 'attack') continue;
                    const id = command?.command_id ?? command?.id;
                    if (id === undefined || id === null || seen.has(String(id))) continue;
                    seen.add(String(id));
                    fresh.push({ id: String(id), command });
                }
                if (!state.discordBaselineReady || baseline) {
                    saveDiscordSeenIds([...ids, ...fresh.map(item => item.id)]);
                    state.discordBaselineReady = true;
                    return;
                }
                if (fresh.length) saveDiscordSeenIds([...ids, ...fresh.map(item => item.id)]);
                for (const item of fresh) {
                    try { services.overviewService?.formatCommand?.(item.command); } catch (e) { }
                    sendDiscordAttack(item.command);
                }
            });
        } catch (e) {
            state.discordPollInProgress = false;
        }
    }

    function startDiscordMonitor() {
        if (state.discordMonitorTimer) clearInterval(state.discordMonitorTimer);
        state.discordBaselineReady = false;
        if (!state.settings.discordEnabled) return;
        pollDiscordIncoming(true);
        state.discordMonitorTimer = setInterval(() => pollDiscordIncoming(false), 20000);
    }

    function renderDiscordPanel() {
        const panel = state.ui.panels.discord;
        if (!panel) return;
        panel.innerHTML = `
            <div class="tw2-def-section">
                <div class="tw2-def-section-title">Powiadomienia o atakach na Discord</div>
                <div class="tw2-def-muted" style="margin-bottom:10px;">Wklej adres webhooka utworzonego przez administratora serwera Discord. Peepeedef będzie sprawdzał nadchodzące rozkazy i wysyłał nowe ataki na kanał przypisany do webhooka.</div>
                <div class="tw2-def-field" style="align-items:flex-start;">
                    <span style="min-width:120px;">Adres webhooka:</span>
                    <input type="password" autocomplete="off" spellcheck="false" class="tw2-def-input" id="tw2-def-discord-webhook" style="flex:1;min-width:220px;" value="${escapeHtml(state.settings.discordWebhookUrl || '')}" placeholder="https://discord.com/api/webhooks/...">
                </div>
                <label class="tw2-def-checkbox" style="margin-top:10px;">
                    <input type="checkbox" id="tw2-def-discord-enabled" ${state.settings.discordEnabled ? 'checked' : ''}>
                    <span>Włącz powiadomienia o nowych atakach</span>
                </label>
                <div class="tw2-def-toolbar" style="margin-top:12px;">
                    <button type="button" class="tw2-def-btn tw2-def-btn-green" id="tw2-def-discord-save">Zapisz ustawienia</button>
                    <button type="button" class="tw2-def-btn" id="tw2-def-discord-test">Wyślij test</button>
                    <span id="tw2-def-discord-status" class="tw2-def-muted"></span>
                </div>
            </div>
            <div class="tw2-def-section">
                <div class="tw2-def-section-title">Ważne informacje</div>
                <ul>
                    <li>Powiadomienia działają, gdy Tribal Wars 2 jest otwarte, a Peepeedef działa w przeglądarce.</li>
                    <li>Po włączeniu monitorowania aktualnie istniejące ataki są zapamiętywane bez wysyłania zaległych wiadomości. Powiadomienia dotyczą nowych ataków.</li>
                    <li>Webhook jest sekretnym adresem. Jest przechowywany lokalnie w przeglądarce; każda osoba, która go pozna, może wysyłać wiadomości na przypisany kanał. Nie udostępniaj go publicznie.</li>
                    <li>Wyłączenie opcji zatrzymuje monitorowanie. Nie usuwa webhooka z ustawień.</li>
                </ul>
            </div>`;

        const input = panel.querySelector('#tw2-def-discord-webhook');
        const toggle = panel.querySelector('#tw2-def-discord-enabled');
        const status = panel.querySelector('#tw2-def-discord-status');
        panel.querySelector('#tw2-def-discord-save')?.addEventListener('click', () => {
            const url = String(input?.value || '').trim();
            if (url && !isValidDiscordWebhook(url)) {
                if (status) status.textContent = 'Nieprawidłowy adres webhooka Discord.';
                return;
            }
            state.settings.discordWebhookUrl = url;
            state.settings.discordEnabled = Boolean(toggle?.checked && url);
            saveSettings();
            startDiscordMonitor();
            if (status) status.textContent = state.settings.discordEnabled ? 'Zapisano. Monitorowanie aktywne.' : 'Zapisano. Monitorowanie wyłączone.';
        });
        panel.querySelector('#tw2-def-discord-test')?.addEventListener('click', () => {
            const url = String(input?.value || '').trim();
            if (!isValidDiscordWebhook(url)) {
                if (status) status.textContent = 'Najpierw wklej prawidłowy adres webhooka.';
                return;
            }
            state.settings.discordWebhookUrl = url;
            saveSettings();
            if (status) status.textContent = 'Wysyłanie testu…';
            sendDiscordPayload({
                username: 'Peepeedef',
                allowed_mentions: { parse: [] },
                embeds: [{
                    title: 'Test połączenia Peepeedef',
                    description: 'Połączenie z kanałem Discord działa poprawnie.',
                    color: 5763719,
                    timestamp: new Date().toISOString()
                }]
            }, (ok, message) => { if (status) status.textContent = message; });
        });
    }

    function bindGameEvents(services) {
        if (!services || !services.$rootScope || state.eventsBound) return;
        state.eventsBound = true;

        const etp = services.eventTypeProvider || {};
        const eventsToWatch = [
            etp.VILLAGE_SELECTED,
            etp.ARMY_PRODUCED,
            etp.COMMAND_SENT,
            etp.COMMAND_RETURNED,
            etp.VILLAGE_UNIT_INFO,
            etp.VILLAGE_SELECTED_CHANGED,
            etp.GAME_STATE_ALL_VILLAGES_READY
        ].filter(Boolean);

        let debounceTimer = null;
        const scheduleRefresh = () => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                runScan(true);
            }, 600);
        };

        for (const ev of eventsToWatch) {
            try { services.$rootScope.$on(ev, scheduleRefresh); } catch (e) { }
        }
        if (etp.COMMAND_INCOMING) {
            try { services.$rootScope.$on(etp.COMMAND_INCOMING, () => setTimeout(() => pollDiscordIncoming(false), 900)); } catch (e) { }
        }
    }

    function bootstrap() {
        let attempts = 0;
        const maxAttempts = 360;
        let gameStates = null;
        let requireRequested = false;
        let initialized = false;

        const requestGameStates = () => {
            if (requireRequested) return;
            const amdRequire = gameWindow.require;
            if (typeof amdRequire !== 'function') return;
            requireRequested = true;
            try {
                amdRequire(['conf/gameStates'], (states) => {
                    gameStates = states || null;
                });
            } catch (e) {
                requireRequested = false;
                gameStates = null;
            }
        };

        const isMapInitialized = (services) => {
            try {
                const mapController = services.transferredSharedDataService
                    ?.getSharedData('MapController');
                return Boolean(mapController && mapController.isInitialized);
            } catch (e) {
                return false;
            }
        };

        const areAllVillagesReady = (services) => {
            try {
                const gameState = services.modelDataService?.getGameState?.();
                const readyKey = gameStates?.ALL_VILLAGES_READY;
                if (gameState && readyKey !== undefined) {
                    return Boolean(gameState.getGameState(readyKey));
                }
            } catch (e) {
            }
            return false;
        };

        const initTimer = setInterval(() => {
            attempts += 1;
            requestGameStates();

            const services = resolveGameServices();
            if (services && services.modelDataService) {
                bindGameEvents(services);

                const villages = getVillagesFromModel(services.modelDataService);
                const mapReady = isMapInitialized(services);
                const villagesReady = areAllVillagesReady(services);

                if (mapReady && villagesReady && villages.length > 0) {
                    initialized = true;
                    buildInterface();
                    runScan(true);
                    startDiscordMonitor();
                    clearInterval(initTimer);
                    return;
                }
            }

            if (attempts >= maxAttempts) {
                clearInterval(initTimer);
            }
        }, 500);

        setInterval(() => {
            const wrapper = document.getElementById('wrapper');
            const launcher = document.getElementById('tw2-def-launcher');
            if (initialized && wrapper && launcher && launcher.parentElement !== wrapper) {
                wrapper.appendChild(launcher);
            }
        }, 3000);

        // Zdarzenia gry nie zawsze obejmują zmianę liczby jednostek (np. zakończenie rekrutacji).
        // Lekki odczyt cykliczny aktualizuje snapshot i wykrywa przyrosty bez wykonywania akcji w grze.
        setInterval(() => {
            if (!initialized || state.isScanning) return;
            runScan(true);
        }, 5000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
    } else {
        bootstrap();
    }
})();

