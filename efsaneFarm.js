(function () {
    'use strict';

    function waitForElement(selector, callback) {
        const interval = setInterval(() => {
            const el = document.querySelector(selector);
            if (el) {
                clearInterval(interval);
                callback(el);
            }
        }, 300);
    }

    const plunderListSelector = document.querySelector('#plunder_list') ? '#plunder_list' : '#plunder_list_wrapper';

    waitForElement(plunderListSelector, (plunderList) => {
        const delayMs = 300;
        let selectedButtons = JSON.parse(localStorage.getItem('farmbot_buttons')) || ['a', 'b', 'c'];
        let autoSwitch = JSON.parse(localStorage.getItem('farmbot_autoSwitch')) ?? true;
        let refreshInterval = parseInt(localStorage.getItem('farmbot_refreshInterval')) || 15;
        let isRunning = JSON.parse(localStorage.getItem('farmbot_running')) ?? false;
        let onlyFullLoot = JSON.parse(localStorage.getItem('farmbot_onlyFullLoot')) ?? false;
        let rawPriority = JSON.parse(localStorage.getItem('farmbot_rawPriority')) ?? false;

        const updateStatus = (msg) => document.getElementById('farm-status').textContent = msg;

        const panel = document.createElement('div');
        panel.style = `
            background: #f4f4f4;
            border: 2px solid #555;
            border-radius: 8px;
            padding: 6px 10px;
            margin-bottom: 10px;
            font-size: 13px;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 10px;
            z-index: 9999;
        `;

        panel.innerHTML = `
            <strong>⚔️ OSEİDON EFSANESİ TR+IT</strong>
            <label><input type="checkbox" id="chkA"> A</label>
            <label><input type="checkbox" id="chkB"> B</label>
            <label><input type="checkbox" id="chkC"> C</label>
            <label>Yenileme (sn): <input type="number" id="refreshInput" value="${refreshInterval}" style="width:50px"></label>
            <label><input type="checkbox" id="chkOnlyFullLoot"> Sadece Tam Yağma</label>
            <button id="toggleSwitch"></button>
            <button id="startBtn"></button>
            <span id="farm-status">Hazır</span>
        `;

        plunderList.parentNode.insertBefore(panel, plunderList);

        const chkA = document.getElementById('chkA');
        const chkB = document.getElementById('chkB');
        const chkC = document.getElementById('chkC');
        const chkFullLoot = document.getElementById('chkOnlyFullLoot');
        const toggleBtn = document.getElementById('toggleSwitch');
        const startBtn = document.getElementById('startBtn');
        const refreshInput = document.getElementById('refreshInput');

        chkA.checked = selectedButtons.includes('a');
        chkB.checked = selectedButtons.includes('b');
        chkC.checked = selectedButtons.includes('c');
        chkFullLoot.checked = onlyFullLoot;

        toggleBtn.textContent = autoSwitch ? '✅ Köy Gezinme AÇIK' : '❌ Köy Gezinme KAPALI';
        startBtn.textContent = isRunning ? '⏹️ Durdur' : '▶️ Başlat';

        function saveSelectedButtons() {
            selectedButtons = [];
            if (chkA.checked) selectedButtons.push('a');
            if (chkB.checked) selectedButtons.push('b');
            if (chkC.checked) selectedButtons.push('c');
            localStorage.setItem('farmbot_buttons', JSON.stringify(selectedButtons));
        }

        chkA.addEventListener('change', saveSelectedButtons);
        chkB.addEventListener('change', saveSelectedButtons);
        chkC.addEventListener('change', saveSelectedButtons);

        chkFullLoot.addEventListener('change', () => {
            onlyFullLoot = chkFullLoot.checked;
            localStorage.setItem('farmbot_onlyFullLoot', JSON.stringify(onlyFullLoot));
        });

        refreshInput.addEventListener('change', (e) => {
            const val = parseInt(e.target.value);
            if (!isNaN(val) && val > 0) {
                refreshInterval = val;
                localStorage.setItem('farmbot_refreshInterval', refreshInterval);
            } else {
                alert("❗ Lütfen geçerli bir sayı girin (örn: 10, 20, 30)");
                e.target.value = refreshInterval;
            }
        });

        toggleBtn.addEventListener('click', () => {
            autoSwitch = !autoSwitch;
            localStorage.setItem('farmbot_autoSwitch', JSON.stringify(autoSwitch));
            toggleBtn.textContent = autoSwitch ? '✅ Köy Gezinme AÇIK' : '❌ Köy Gezinme KAPALI';
        });

        // Ham Madde ve Rapid Mod checkboxları
        const rawPriorityLabel = document.createElement('label');
        rawPriorityLabel.style = 'margin-left:10px;';
        rawPriorityLabel.innerHTML = `<input type="checkbox" id="chkRawPriority"> ⚙️ Ham Madde Önceliği`;
        panel.appendChild(rawPriorityLabel);

        const chkRawPriority = document.getElementById('chkRawPriority');
        chkRawPriority.checked = rawPriority;

        chkRawPriority.addEventListener('change', () => {
            rawPriority = chkRawPriority.checked;
            localStorage.setItem('farmbot_rawPriority', JSON.stringify(rawPriority));
        });

        const chkRapidMode = document.createElement('label');
        chkRapidMode.style = 'margin-left:10px;';
        chkRapidMode.innerHTML = `<input type="checkbox" id="chkRapidMode"> 🔥 Hızlı Mod (1sn 4-5 saldırı)`;
        panel.appendChild(chkRapidMode);

        const chkRapid = document.getElementById('chkRapidMode');
        chkRapid.checked = JSON.parse(localStorage.getItem('farmbot_rapid')) ?? false;

        chkRapid.addEventListener('change', () => {
            localStorage.setItem('farmbot_rapid', JSON.stringify(chkRapid.checked));
            if (chkRapid.checked && isRunning) startRapidFarmLoop();
        });

        startBtn.addEventListener('click', () => {
            isRunning = !isRunning;
            localStorage.setItem('farmbot_running', JSON.stringify(isRunning));
            startBtn.textContent = isRunning ? '⏹️ Durdur' : '▶️ Başlat';
            if (isRunning) {
                if (chkRapid.checked) startRapidFarmLoop();
                else fastFarmLoop();
            }
        });

        function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

        function isFullLootRow(row) {
            return !!row.querySelector('img[src*="max_loot"]');
        }

        function isRawMaterialRow(row) {
            const imgs = row.querySelectorAll('img');
            return Array.from(imgs).some(img => /holz|lehm|eisen|raw_material_icon/i.test(img.src));
        }

        let retryCounter = 0;
        const maxRetryFast = 2;
        const retryDelay = 1000;

        async function fastFarmLoop() {
            if (!isRunning || chkRapid.checked) return;

            let rows = Array.from(document.querySelectorAll(`${plunderListSelector} tr`));

            if (rawPriority) rows.sort((a,b)=>(isRawMaterialRow(b)?1:0)-(isRawMaterialRow(a)?1:0));
            else rows.sort((a,b)=>(isFullLootRow(b)?1:0)-(isFullLootRow(a)?1:0));

            let attacksDone = 0;

            for (let row of rows) {
                if (!!row.querySelector('img[src*="command/attack"]')) continue;
                if (onlyFullLoot && !isFullLootRow(row)) continue;

                for (let btn of selectedButtons) {
                    const btnEl = row.querySelector(`a.farm_icon_${btn}:not(.farm_icon_disabled)`);
                    if (btnEl) {
                        btnEl.click();
                        attacksDone++;
                        await sleep(200);
                        break;
                    }
                }
            }

            if (attacksDone > 0) retryCounter = 0;
            else retryCounter++;

            if (attacksDone === 0 && retryCounter >= maxRetryFast && autoSwitch) {
                const nextVillage = document.querySelector("#village_switch_right a");
                if (nextVillage && isRunning) {
                    updateStatus("🔁 Köy değiştiriliyor...");
                    await sleep(delayMs);
                    nextVillage.click();
                    return;
                }
            } else setTimeout(fastFarmLoop, retryDelay);
        }

        async function startRapidFarmLoop() {
            if (!isRunning || !chkRapid.checked) return;

            let rows = Array.from(document.querySelectorAll(`${plunderListSelector} tr`));
            if (rawPriority) rows.sort((a,b)=>(isRawMaterialRow(b)?1:0)-(isRawMaterialRow(a)?1:0));
            else rows.sort((a,b)=>(isFullLootRow(b)?1:0)-(isFullLootRow(a)?1:0));

            let attacksDone = 0;

            for (let row of rows) {
                if (!isRunning || !chkRapid.checked) return;
                if (!!row.querySelector('img[src*="command/attack"]')) continue;
                if (onlyFullLoot && !isFullLootRow(row)) continue;

                for (let btn of selectedButtons) {
                    const btnEl = row.querySelector(`a.farm_icon_${btn}:not(.farm_icon_disabled)`);
                    if (btnEl) {
                        btnEl.click();
                        attacksDone++;
                        await sleep(200);
                        break;
                    }
                }
            }

            if (attacksDone > 0) {
                updateStatus(`🔥 ${attacksDone} hızlı saldırı yapıldı.`);
                setTimeout(startRapidFarmLoop, 1000);
            } else {
                updateStatus("🛑 Asker kalmadı veya hedef yok. Sayfa yenileniyor...");
                await sleep(800);
                location.reload();
            }
        }

        setInterval(() => {
            if (isRunning && refreshInterval > 0) location.reload();
        }, refreshInterval*1000);

        if (isRunning) {
            updateStatus("Otomatik başlatılıyor...");
            startBtn.textContent = '⏹️ Durdur';
            if (chkRapid.checked) startRapidFarmLoop();
            else fastFarmLoop();
        } else updateStatus("Hazır. ▶️ ile başlatabilirsiniz.");

    });
})();
