/**
 * Test fixture: the ARG Service Vans prototype pricebook (seed.json gt/ft/kt), keyed by the
 * prototype keys. Sample catalog only — used by pricing.test.ts to pin the prototype numbers.
 * Not imported by app code.
 */

import type { Pricebook } from "./pricing";

export const PROTOTYPE_PRICEBOOK: Pricebook = {
  "parts": {
    "P-CMP-3T": {
      "id": "P-CMP-3T",
      "name": "Scroll compressor, 3-ton R-410A",
      "sku": "CMP-SCR-36",
      "cost": 640,
      "price": 1450,
      "laborHours": 4,
      "unit": null
    },
    "P-CFM-14": {
      "id": "P-CFM-14",
      "name": "Condenser fan motor, 1/4 HP 825 RPM",
      "sku": "MTR-CF-14",
      "cost": 92,
      "price": 285,
      "laborHours": 1,
      "unit": null
    },
    "P-CAP-455": {
      "id": "P-CAP-455",
      "name": "Dual run capacitor, 45/5 MFD 440V",
      "sku": "CAP-455-440",
      "cost": 14,
      "price": 165,
      "laborHours": 0.5,
      "unit": null
    },
    "P-CON-30": {
      "id": "P-CON-30",
      "name": "Contactor, 2-pole 30A 24V coil",
      "sku": "CON-2P-30",
      "cost": 18,
      "price": 175,
      "laborHours": 0.5,
      "unit": null
    },
    "P-COIL-3T": {
      "id": "P-COIL-3T",
      "name": "Condenser coil, 3-ton",
      "sku": "COIL-CD-36",
      "cost": 520,
      "price": 1250,
      "laborHours": 5,
      "unit": null
    },
    "P-FB-22": {
      "id": "P-FB-22",
      "name": "Condenser fan blade, 22 in 4-wing",
      "sku": "FB-22-4W",
      "cost": 38,
      "price": 120,
      "laborHours": 0.5,
      "unit": null
    },
    "P-R410": {
      "id": "P-R410",
      "name": "R-410A refrigerant",
      "sku": "REF-410A",
      "cost": 18,
      "price": 95,
      "laborHours": 0.5,
      "unit": "lb"
    },
    "P-FD-3T": {
      "id": "P-FD-3T",
      "name": "Filter drier, 3/8 in liquid line",
      "sku": "FD-38-LL",
      "cost": 16,
      "price": 110,
      "laborHours": 0.75,
      "unit": null
    },
    "P-IND-80": {
      "id": "P-IND-80",
      "name": "Inducer motor assembly",
      "sku": "IND-80-ASM",
      "cost": 210,
      "price": 585,
      "laborHours": 1.5,
      "unit": null
    },
    "P-HSI": {
      "id": "P-HSI",
      "name": "Hot surface igniter, silicon nitride",
      "sku": "HSI-SN-120",
      "cost": 22,
      "price": 195,
      "laborHours": 0.5,
      "unit": null
    },
    "P-FS": {
      "id": "P-FS",
      "name": "Flame sensor",
      "sku": "FS-ROD-01",
      "cost": 8,
      "price": 125,
      "laborHours": 0.25,
      "unit": null
    },
    "P-ICB": {
      "id": "P-ICB",
      "name": "Integrated furnace control board",
      "sku": "ICB-80-2S",
      "cost": 165,
      "price": 545,
      "laborHours": 1,
      "unit": null
    },
    "P-BLW-ECM": {
      "id": "P-BLW-ECM",
      "name": "ECM blower motor, 1/2 HP",
      "sku": "BLW-ECM-12",
      "cost": 410,
      "price": 1150,
      "laborHours": 1.5,
      "unit": null
    },
    "P-GV": {
      "id": "P-GV",
      "name": "Gas valve, 2-stage natural gas",
      "sku": "GV-2ST-NAT",
      "cost": 120,
      "price": 425,
      "laborHours": 1,
      "unit": null
    },
    "P-PS": {
      "id": "P-PS",
      "name": "Pressure switch",
      "sku": "PS-080-WC",
      "cost": 28,
      "price": 185,
      "laborHours": 0.5,
      "unit": null
    },
    "P-LS": {
      "id": "P-LS",
      "name": "Rollout / limit switch",
      "sku": "LS-RO-300",
      "cost": 15,
      "price": 135,
      "laborHours": 0.5,
      "unit": null
    },
    "P-WGC": {
      "id": "P-WGC",
      "name": "Gas control valve / thermostat",
      "sku": "WGC-50-NAT",
      "cost": 145,
      "price": 465,
      "laborHours": 1,
      "unit": null
    },
    "P-ANODE": {
      "id": "P-ANODE",
      "name": "Anode rod, magnesium 44 in",
      "sku": "AND-MG-44",
      "cost": 24,
      "price": 165,
      "laborHours": 0.75,
      "unit": null
    },
    "P-DIP": {
      "id": "P-DIP",
      "name": "Dip tube",
      "sku": "DIP-50-PEX",
      "cost": 12,
      "price": 110,
      "laborHours": 0.75,
      "unit": null
    },
    "P-TPV": {
      "id": "P-TPV",
      "name": "T&P relief valve, 3/4 in",
      "sku": "TPV-075",
      "cost": 18,
      "price": 145,
      "laborHours": 0.5,
      "unit": null
    },
    "P-BURN": {
      "id": "P-BURN",
      "name": "Burner assembly",
      "sku": "BRN-50-ASM",
      "cost": 85,
      "price": 315,
      "laborHours": 1,
      "unit": null
    },
    "P-TPILE": {
      "id": "P-TPILE",
      "name": "Thermopile",
      "sku": "TPL-750",
      "cost": 16,
      "price": 140,
      "laborHours": 0.5,
      "unit": null
    },
    "P-MS-PCB": {
      "id": "P-MS-PCB",
      "name": "Indoor unit control board",
      "sku": "MS-PCB-12",
      "cost": 120,
      "price": 420,
      "laborHours": 1,
      "unit": null
    },
    "P-MS-BFM": {
      "id": "P-MS-BFM",
      "name": "Indoor cross-flow blower motor",
      "sku": "MS-BFM-12",
      "cost": 68,
      "price": 295,
      "laborHours": 1.25,
      "unit": null
    },
    "P-MS-EEV": {
      "id": "P-MS-EEV",
      "name": "Electronic expansion valve coil",
      "sku": "MS-EEV-12",
      "cost": 42,
      "price": 245,
      "laborHours": 1,
      "unit": null
    },
    "P-MS-THM": {
      "id": "P-MS-THM",
      "name": "Thermistor sensor kit",
      "sku": "MS-THM-KIT",
      "cost": 12,
      "price": 125,
      "laborHours": 0.5,
      "unit": null
    },
    "P-MS-CMP": {
      "id": "P-MS-CMP",
      "name": "Rotary compressor, 12k BTU",
      "sku": "MS-CMP-12",
      "cost": 380,
      "price": 1150,
      "laborHours": 4,
      "unit": null
    }
  },
  "services": {
    "S-DIAG": {
      "id": "S-DIAG",
      "name": "Diagnostic service call",
      "sku": "SVC-DIAG",
      "cost": 0,
      "price": 89,
      "laborHours": 1
    },
    "S-CLUB": {
      "id": "S-CLUB",
      "name": "Comfort Club membership, 1 year",
      "sku": "SVC-CLUB",
      "cost": 40,
      "price": 179,
      "laborHours": 0
    },
    "S-PERMIT": {
      "id": "S-PERMIT",
      "name": "Permit and inspection",
      "sku": "SVC-PRMT",
      "cost": 95,
      "price": 150,
      "laborHours": 0
    },
    "S-HAUL": {
      "id": "S-HAUL",
      "name": "Remove and dispose of old equipment",
      "sku": "SVC-HAUL",
      "cost": 30,
      "price": 125,
      "laborHours": 0.5
    },
    "S-TUNE": {
      "id": "S-TUNE",
      "name": "Seasonal tune-up",
      "sku": "SVC-TUNE",
      "cost": 15,
      "price": 129,
      "laborHours": 1
    },
    "S-AFTER": {
      "id": "S-AFTER",
      "name": "After-hours premium",
      "sku": "SVC-AFHR",
      "cost": 0,
      "price": 150,
      "laborHours": 0
    }
  },
  "models": {
    "EQ-AC36": {
      "id": "EQ-AC36",
      "name": "3-ton 16 SEER2 condenser",
      "brand": "ThermaCore",
      "sku": "TC16-36",
      "cost": 2150,
      "price": 5400,
      "installHours": 8,
      "warrantyText": "10-yr parts, 2-yr labor",
      "bom": [
        {
          "partId": "P-CMP-3T",
          "qty": 1
        },
        {
          "partId": "P-COIL-3T",
          "qty": 1
        },
        {
          "partId": "P-CFM-14",
          "qty": 1
        },
        {
          "partId": "P-FB-22",
          "qty": 1
        },
        {
          "partId": "P-CAP-455",
          "qty": 1
        },
        {
          "partId": "P-CON-30",
          "qty": 1
        },
        {
          "partId": "P-FD-3T",
          "qty": 1
        },
        {
          "partId": "P-R410",
          "qty": 8
        }
      ]
    },
    "EQ-FN80": {
      "id": "EQ-FN80",
      "name": "80k BTU 80% gas furnace, upflow",
      "brand": "ThermaCore",
      "sku": "TC80-080",
      "cost": 1180,
      "price": 3200,
      "installHours": 7,
      "warrantyText": "10-yr parts, 2-yr labor",
      "bom": [
        {
          "partId": "P-BLW-ECM",
          "qty": 1
        },
        {
          "partId": "P-IND-80",
          "qty": 1
        },
        {
          "partId": "P-ICB",
          "qty": 1
        },
        {
          "partId": "P-GV",
          "qty": 1
        },
        {
          "partId": "P-HSI",
          "qty": 1
        },
        {
          "partId": "P-FS",
          "qty": 1
        },
        {
          "partId": "P-PS",
          "qty": 1
        },
        {
          "partId": "P-LS",
          "qty": 2
        }
      ]
    },
    "EQ-WH50": {
      "id": "EQ-WH50",
      "name": "50-gal gas water heater, 40k BTU",
      "brand": "AquaCore",
      "sku": "AQ50-40N",
      "cost": 780,
      "price": 2100,
      "installHours": 4,
      "warrantyText": "6-yr tank, 1-yr labor",
      "bom": [
        {
          "partId": "P-WGC",
          "qty": 1
        },
        {
          "partId": "P-BURN",
          "qty": 1
        },
        {
          "partId": "P-TPILE",
          "qty": 1
        },
        {
          "partId": "P-ANODE",
          "qty": 1
        },
        {
          "partId": "P-DIP",
          "qty": 1
        },
        {
          "partId": "P-TPV",
          "qty": 1
        }
      ]
    },
    "EQ-MS12": {
      "id": "EQ-MS12",
      "name": "12k BTU ductless heat pump",
      "brand": "Kestrel",
      "sku": "KS12-HP",
      "cost": 1150,
      "price": 3600,
      "installHours": 6,
      "warrantyText": "10-yr parts, 1-yr labor",
      "bom": [
        {
          "partId": "P-MS-CMP",
          "qty": 1
        },
        {
          "partId": "P-MS-PCB",
          "qty": 1
        },
        {
          "partId": "P-MS-BFM",
          "qty": 1
        },
        {
          "partId": "P-MS-EEV",
          "qty": 1
        },
        {
          "partId": "P-MS-THM",
          "qty": 1
        },
        {
          "partId": "P-R410",
          "qty": 3
        }
      ]
    }
  }
};
