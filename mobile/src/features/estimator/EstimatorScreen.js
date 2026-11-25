import React, { useState, useEffect, useMemo } from 'react';
import {
  StatusBar,
  ScrollView,
  View,
  Text,
  Alert,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Estimator Components
import Header from '../../components/Header';
import TemplateSelector from '../../components/TemplateSelector';
import WoodTypeSelector from '../../components/WoodTypeSelector';
import DoorFrameForm from '../../components/DoorFrameForm';
import CustomBlocksForm from '../../components/CustomBlocksForm';
import LabourCarvingSection from '../../components/LabourCarvingSection';
import StickySummaryBar from '../../components/StickySummaryBar';
import SummaryDetailModal from '../../components/SummaryDetailModal';
import SavedEstimatesModal from '../../components/SavedEstimatesModal';
import WoodTypesModal from '../../components/WoodTypesModal';


// Utilities
import { calculateEstimate, ESTIMATION_ENGINE_VERSION } from '../../utils/estimationEngine';
import { Storage, DEFAULT_WOOD_TYPES } from '../../utils/storage';
import { shareEstimate } from '../../utils/shareUtils';
import { api } from '../../lib/api';

const STANDARD_BLOCKS = {
  custom: [{ id: 'b1', pcs: '1', l: '', lu: 'ft', w: '', wu: 'in', t: '', tu: 'in' }],
  standard_door: [{ id: 'b1', pcs: '1', l: '7', lu: 'ft', w: '3', wu: 'ft', t: '1.5', tu: 'in' }],
  window_frame: [
    { id: 'b1', pcs: '1', l: '4', lu: 'ft', w: '4', wu: 'in', t: '2.5', tu: 'in' },
    { id: 'b2', pcs: '1', l: '4', lu: 'ft', w: '4', wu: 'in', t: '2.5', tu: 'in' },
    { id: 'b3', pcs: '1', l: '5', lu: 'ft', w: '4', wu: 'in', t: '2.5', tu: 'in' },
    { id: 'b4', pcs: '1', l: '5', lu: 'ft', w: '4', wu: 'in', t: '2.5', tu: 'in' },
  ],
};

const INITIAL_FORM_DATA = {
  activeTemplate: 'custom',
  // Door Frame
  dfThicknessOption: '5x3',
  dfCustomW: '',
  dfCustomWUnit: 'in',
  dfCustomT: '',
  dfCustomTUnit: 'in',
  dfHeight: '7',
  dfHeightUnit: 'ft',
  dfWidth: '3.5',
  dfWidthUnit: 'ft',
  excludeBottomPiece: false,
  // Border Frame
  hasBorder: false,
  borderThicknessOption: '4x1.5',
  borderCustomW: '',
  borderCustomWUnit: 'in',
  borderCustomT: '',
  borderCustomTUnit: 'in',
  hasArch: false,
  archHeight: '1',
  archHeightUnit: 'ft',
  // Multi Blocks
  blocks: STANDARD_BLOCKS.custom,
  // Carving & Labour
  hasCarving: false,
  carvingRateOption: '5',
  carvingRate: '',
  mainCarvingFace: 'w',
  fittingLabour: '1200',
  labourItems: [],
  version: ESTIMATION_ENGINE_VERSION,
};

function MainApp() {
  const insets = useSafeAreaInsets();
  // Safe status bar top inset on Android & iOS
  const topPadding = Platform.OS === 'android'
    ? Math.max(insets.top, StatusBar.currentHeight || 28)
    : insets.top;
  const bottomPadding = insets.bottom;

  // Estimator State
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);
  const [woodTypes, setWoodTypes] = useState(DEFAULT_WOOD_TYPES);
  const [selectedWood, setSelectedWood] = useState(DEFAULT_WOOD_TYPES[0]);
  const [savedEstimates, setSavedEstimates] = useState([]);
  const [currentEstimateName, setCurrentEstimateName] = useState('');
  const [editingEstimateId, setEditingEstimateId] = useState(null);

  // Estimator Modals
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [saveModalVisible, setSaveModalVisible] = useState(false);
  const [libraryModalVisible, setLibraryModalVisible] = useState(false);
  const [woodModalVisible, setWoodModalVisible] = useState(false);

  // Initialize storage
  useEffect(() => {
    (async () => {
      // Wood Estimator storage
      const storedWoodTypes = await Storage.getWoodTypes();
      setWoodTypes(storedWoodTypes);

      const savedSelectedId = await Storage.getSelectedWoodId();
      if (savedSelectedId) {
        const found = storedWoodTypes.find((w) => w.id === savedSelectedId);
        if (found) setSelectedWood(found);
        else setSelectedWood(storedWoodTypes[0]);
      } else if (storedWoodTypes.length > 0) {
        setSelectedWood(storedWoodTypes[0]);
      }

      const storedEstimates = await Storage.getSavedEstimates();
      setSavedEstimates(storedEstimates);

      // Wood prices come from the server (the source of truth, same as the web and the order
      // estimates); the copy on the phone is only an offline fallback. [MOB-03]
      try {
        const serverWoods = await api.get('/wood-types');
        if (Array.isArray(serverWoods) && serverWoods.length > 0) {
          setWoodTypes(serverWoods);
          await Storage.saveWoodTypes(serverWoods);
          const keepId = savedSelectedId && serverWoods.some((w) => w.id === savedSelectedId) ? savedSelectedId : serverWoods[0].id;
          setSelectedWood(serverWoods.find((w) => w.id === keepId));
        }
      } catch {
        // offline: keep the last prices saved on the phone
      }
    })();
  }, []);

  const updateFormData = (updates) => {
    setFormData((prev) => ({ ...prev, ...updates }));
  };

  // Prices are managed on the web so every phone and the web price the same way [MOB-03]
  const showWoodPricesNote = () =>
    Alert.alert('Wood prices', 'Wood prices are managed on the web: Wood Estimator → Manage Wood Types. The app uses those prices.');

  const handleSelectWood = async (wood) => {
    setSelectedWood(wood);
    await Storage.saveSelectedWoodId(wood.id);
  };

  // Switch Templates
  const handleSelectTemplate = (templateId) => {
    if (templateId === formData.activeTemplate) return;

    let newBlocks = formData.blocks;
    if (templateId === 'custom') newBlocks = STANDARD_BLOCKS.custom;
    else if (templateId === 'standard_door') newBlocks = STANDARD_BLOCKS.standard_door;
    else if (templateId === 'window_frame') newBlocks = STANDARD_BLOCKS.window_frame;

    updateFormData({
      activeTemplate: templateId,
      blocks: newBlocks,
    });
  };

  // Auto-sync labour when border is toggled in door frame
  useEffect(() => {
    if (formData.activeTemplate === 'door_frame') {
      if (formData.hasBorder) {
        updateFormData({
          fittingLabour: '2000',
          hasCarving: true,
        });
      } else {
        updateFormData({
          fittingLabour: '1200',
        });
      }
    }
  }, [formData.hasBorder, formData.activeTemplate]);

  // Real-time Calculation
  const estimateData = useMemo(() => {
    return calculateEstimate(
      {
        ...formData,
        selectedWoodId: selectedWood?.id,
      },
      woodTypes
    );
  }, [formData, selectedWood, woodTypes]);

  // Reset Form
  const handleReset = () => {
    Alert.alert('Reset Form', 'Start a new calculation?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        onPress: () => {
          setFormData(INITIAL_FORM_DATA);
          setCurrentEstimateName('');
          setEditingEstimateId(null);
        },
      },
    ]);
  };

  // Save Estimate
  const handleSaveEstimate = async (name) => {
    try {
      const payload = {
        id: editingEstimateId || `est-${Date.now()}`,
        name: name,
        totalCost: estimateData.finalCost,
        data: {
          ...formData,
          selectedWoodId: selectedWood?.id,
        },
      };

      const saved = await Storage.saveEstimate(payload);
      setEditingEstimateId(saved.id);
      setCurrentEstimateName(saved.name);

      const updatedList = await Storage.getSavedEstimates();
      setSavedEstimates(updatedList);
      Alert.alert('Saved', `"${saved.name}" saved successfully to offline library!`);
    } catch (e) {
      Alert.alert('Error', 'Failed to save estimate');
    }
  };

  // Load Estimate
  const handleLoadEstimate = (item) => {
    if (!item?.data) return;
    setEditingEstimateId(item.id);
    setCurrentEstimateName(item.name);
    setFormData({
      ...INITIAL_FORM_DATA,
      ...item.data,
    });

    if (item.data.selectedWoodId) {
      const found = woodTypes.find((w) => w.id === item.data.selectedWoodId);
      if (found) setSelectedWood(found);
    }
  };

  // Delete Estimate
  const handleDeleteEstimate = async (id) => {
    try {
      const updated = await Storage.deleteEstimate(id);
      setSavedEstimates(updated);
      if (editingEstimateId === id) {
        setEditingEstimateId(null);
        setCurrentEstimateName('');
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to delete estimate');
    }
  };

  // Update Wood Types
  const handleSaveWoodTypes = async (newTypes) => {
    setWoodTypes(newTypes);
    await Storage.saveWoodTypes(newTypes);
    if (selectedWood) {
      const refreshed = newTypes.find((w) => w.id === selectedWood.id);
      setSelectedWood(refreshed || newTypes[0]);
    }
  };

  // Native Share
  const handleShare = () => {
    shareEstimate(
      estimateData,
      formData,
      selectedWood,
      currentEstimateName || 'Estimate'
    );
  };

  return (
    <View style={[styles.rootContainer, { paddingTop: topPadding }]}>
      {/* RN 0.88 removed StatusBar backgroundColor/translucent; the root view paints behind it (edge-to-edge) */}
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Wood Estimator. The CEO task manager moved to its own app (ceo-tasks/) [MOB-09] */}
          <View style={{ flex: 1 }}>
            {/* App Bar / Header */}
            <Header
              onOpenSaved={() => setLibraryModalVisible(true)}
              onOpenWoodManager={showWoodPricesNote}
              onReset={handleReset}
              onShare={handleShare}
              savedCount={savedEstimates.length}
            />

            {/* Template Segment Selector */}
            <TemplateSelector
              activeTemplate={formData.activeTemplate}
              onSelectTemplate={handleSelectTemplate}
            />

            {/* Wood Species Horizontal Selector */}
            <WoodTypeSelector
              woodTypes={woodTypes}
              selectedWood={selectedWood}
              onSelectWood={handleSelectWood}
              onOpenWoodManager={showWoodPricesNote}
            />

            {/* Main Scrollable Form Body */}
            <ScrollView
              style={styles.mainScroll}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {formData.activeTemplate === 'door_frame' ? (
                <DoorFrameForm
                  formData={formData}
                  updateFormData={updateFormData}
                  computedBlocks={estimateData.computedBlocks}
                  inventoryError={estimateData.inventoryError}
                  innerDimensions={estimateData.innerDimensions}
                />
              ) : (
                <CustomBlocksForm
                  blocks={formData.blocks}
                  onChangeBlocks={(newBlocks) => updateFormData({ blocks: newBlocks })}
                />
              )}

              {/* Labour & Carving Section */}
              <LabourCarvingSection
                formData={formData}
                updateFormData={updateFormData}
                carvingData={{
                  totalCarvingArea: estimateData.totalCarvingArea,
                  totalCarvingCost: estimateData.totalCarvingCost,
                }}
                finishingLabour={estimateData.finishingLabour}
                totalLabour={estimateData.totalLabour}
              />
            </ScrollView>

            {/* Sticky Mobile Summary Bar */}
            <StickySummaryBar
              estimateData={estimateData}
              selectedWood={selectedWood}
              onOpenDetails={() => setDetailModalVisible(true)}
              onOpenSave={() => setSaveModalVisible(true)}
            />

            {/* Estimator Modals */}
            <SummaryDetailModal
              visible={detailModalVisible}
              onClose={() => setDetailModalVisible(false)}
              estimateData={estimateData}
              formData={formData}
              selectedWood={selectedWood}
              onShare={handleShare}
              onOpenSave={() => setSaveModalVisible(true)}
            />

            <SavedEstimatesModal
              visible={saveModalVisible}
              onClose={() => setSaveModalVisible(false)}
              isSaveMode={true}
              currentEstimateName={currentEstimateName}
              totalCost={estimateData.finalCost}
              onSaveCurrent={handleSaveEstimate}
            />

            <SavedEstimatesModal
              visible={libraryModalVisible}
              onClose={() => setLibraryModalVisible(false)}
              isSaveMode={false}
              estimates={savedEstimates}
              onLoadEstimate={handleLoadEstimate}
              onDeleteEstimate={handleDeleteEstimate}
            />

            <WoodTypesModal
              visible={woodModalVisible}
              onClose={() => setWoodModalVisible(false)}
              woodTypes={woodTypes}
              onSaveWoodTypes={handleSaveWoodTypes}
            />
          </View>

        {/* Keep content clear of the system navigation bar */}
        <View style={{ height: bottomPadding, backgroundColor: '#0b1329' }} />
      </KeyboardAvoidingView>
    </View>
  );
}

// Expo Router's root layout provides the SafeAreaProvider.
export default MainApp;

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: '#0f172a', // Matches header background for status bar
  },
  mainScroll: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  scrollContent: {
    paddingBottom: 24,
  },
});
