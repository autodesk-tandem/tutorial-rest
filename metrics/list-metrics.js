/*
    This example demonstrates how to get metrics from given facility and print their latest values.
    
    It uses 2-legged authentication - this requires that application is added to facility as service.
*/
import { createToken } from '../common/auth.js';
import { TandemClient } from '../common/tandemClient.js';
import { QC } from '../common/constants.js';
import { Encoding, getDefaultModel, isLogicalElement } from '../common/utils.js';

// update values below according to your environment
const APS_CLIENT_ID = 'YOUR_CLIENT_ID';
const APS_CLIENT_SECRET = 'YOUR_CLIENT_SECRET';
const FACILITY_URN = 'YOUR_FACILITY_URN';

async function main() {
    // STEP 1 - obtain token. The sample uses 2-legged token but it would also work with 3-legged token
    // assuming that user has access to the facility
    const token = await createToken(APS_CLIENT_ID,
        APS_CLIENT_SECRET, 'data:read');
    const client = new TandemClient(() => {
        return token;
    });
    
    // STEP 2 - get facility and default model. The default model has same id as facility
    const facilityId = FACILITY_URN;
    const facility = await client.getFacility(facilityId);
    const defaultModel = getDefaultModel(facilityId, facility);

    if (!defaultModel) {
        throw new Error(`Default model doesn't exist`);
    }
    // STEP 3 - get metrics from stream configurations
    const streamConfigs = await client.getStreamConfigs(defaultModel.modelId);
    const metrics = streamConfigs.filter(c => c.streamSettings?.calculationSettings);
    // STEP 4 - map elements to metrics. Each metric has link to source element so we can track which metrics belong to which elements
    const sourceMetricMap = new Map();

    for (const metric of metrics) {
        for (const calculation of Object.values(metric.streamSettings.calculationSettings ?? {})) {
            for (const variable of Object.values(calculation.vars ?? {})) {
                for (const { elem} of variable.sourceIdentifiers ?? []) {
                    if (!elem) {
                        continue;
                    }
                    if (!sourceMetricMap.has(elem)) {
                        sourceMetricMap.set(elem, new Set());
                    }
                    sourceMetricMap.get(elem).add(metric.elementId);
                }
            }
        }
    }
    // STEP 5 - get elements
    const elementIds = Array.from(sourceMetricMap.keys());

    if (elementIds.length === 0) {
        throw new Error(`No elements found for the metrics`);
    }
    const elements = await client.getElements(defaultModel.modelId, elementIds);
    // STEP 6 - get last readings for metrics
    const metricSettings = new Map(metrics.map(m => [m?.elementId, m?.streamSettings]));
    const lastReadings = await client.getStreamLastReading(defaultModel.modelId, Array.from(metricSettings.keys()));
    
    for (const element of elements) {
        console.log(`Element: ${element[QC.OName] ?? element[QC.Name]} (${element[QC.Key]})`);
        const elementKey = Encoding.toFullKey(element[QC.Key], isLogicalElement(element[QC.ElementFlags]));
        const metricIds = sourceMetricMap.get(elementKey) ?? new Set();

        for (const metricId of metricIds) {
            const settings = metricSettings.get(metricId);
            const lastReading = lastReadings[metricId];

            if (!lastReading) {
                console.log(`    Metric has no last reading`);
                continue;
            }
            console.log(`    Metric: ${settings?.metricGroup?.name ?? metricId}`);
            const values = lastReading[settings?.metricGroup?.attrID];

            if (!values) {
                console.log(`    Metric readings has no value`);
                continue;
            }
            for (const [ts, value] of Object.entries(values)) {
                console.log(`      ${new Date(Number(ts)).toISOString()}: ${value}`);
            }
        }
    }
}

main()
    .then(() => {
        console.log('success');
        process.exit(0);
    })
    .catch((err) => {
        console.error('failure', err);
        process.exit(1);
    });
