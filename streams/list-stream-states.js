/*
    This example demonstrates how to get states for given facility and related streams.
    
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
    // STEP 3 - read stream configurations
    const streamConfigs = await client.getStreamConfigs(defaultModel.modelId);
    // STEP 4 - build state maps for streams
    const stateMap = new Map();
    const streamStateMap = new Map();

    for (const streamConfig of streamConfigs) {
        const stateSettings = streamConfig.streamSettings?.stateSettings ?? {};

        for (const [attrID, states] of Object.entries(stateSettings)) {
            for (const [ state, stateSetting] of Object.entries(states)) { 
                const stateKey = `${attrID}-${state}-${stateSetting.name}`;

                if (!stateMap.has(stateKey)) {
                    stateMap.set(stateKey, {
                        ...stateSetting,
                        state,
                        id: stateKey,
                        attrID: attrID
                    });
                }
                // STEP 5 - build mapping from stream to its states. Note stream can have 0 to n states applied.
                if (!streamStateMap.has(streamConfig.elementId)) {
                    streamStateMap.set(streamConfig.elementId, new Set());
                }
                streamStateMap.get(streamConfig.elementId).add(stateKey);
            }
        }
    }
    // STEP 6 - get stream elements
    const streamIds = Array.from(streamStateMap.keys());

    if (streamIds.length === 0) {
        console.log(`No streams found for the states`);
        return;
    }
    const streams = await client.getElements(defaultModel.modelId, streamIds);
    // STEP 7 - get model schema and build lookup map
    const schema = await client.getModelSchema(defaultModel.modelId);
    const attributeMap = new Map(schema.attributes.map(attr => [attr.id, attr]));

    for (const stream of streams) {
        const streamKey = Encoding.toFullKey(stream[QC.Key], isLogicalElement(stream[QC.ElementFlags]));

        console.log(`Stream: ${stream[QC.OName] ?? stream[QC.Name]} (${streamKey})`);
        const stateKeys = streamStateMap.get(streamKey) ?? [];

        for (const stateKey of stateKeys) {
            const state = stateMap.get(stateKey);

            console.log(`    State: ${state.name} (${state.state})`);
            console.log(`    Parameter: ${attributeMap.get(state.attrID)?.name ?? state.attrID}`);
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
