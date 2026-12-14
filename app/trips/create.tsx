import { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, KeyboardAvoidingView, Platform, Alert, ActivityIndicator, Image,
} from 'react-native';

import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Trips, KYC, type TripCurrencyDefaults } from '../../src/api/api';
import { Colors, Fonts } from '../../src/theme';
import DatePickerModal from '../../src/components/DatePickerModal';
import TripCreationPolicyModal, { getTripPolicyAccepted } from '../../src/components/TripCreationPolicyModal';

const CATEGORIES = ['Adventure', 'Relaxation', 'Cultural', 'Business', 'Educational', 'Other'];
const TRAVEL_STYLES = ['Adventure', 'Cultural', 'Luxury', 'Budget', 'Backpacking', 'Beach', 'Hiking', 'Wellness'];
// Shown until the defaults load (or if they can't).
const FALLBACK_CURRENCIES = ['USD', 'EUR', 'GBP'];

// Country field is free text: match an ISO code or a name, case-insensitively.
const findCountry = (info: TripCurrencyDefaults | null, text: string) => {
  const t = text.trim().toLowerCase();
  if (!info || !t) return undefined;
  return info.countries.find((c) => c.code.toLowerCase() === t || c.name.toLowerCase() === t);
};

function formatDate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function CreateTripScreen() {
  const [loading, setLoading] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [policyLoading, setPolicyLoading] = useState(true);

  const [coverUri, setCoverUri]       = useState<string | null>(null);
  const [title, setTitle]             = useState('');
  const [description, setDescription] = useState('');
  const [city, setCity]               = useState('');
  const [country, setCountry]         = useState('');
  const [startDate, setStartDate]     = useState('');
  const [endDate, setEndDate]         = useState('');
  const [pickerOpen, setPickerOpen]   = useState<'start' | 'end' | null>(null);
  const [budgetAmount, setBudgetAmount] = useState('');
  const [currency, setCurrency]       = useState('USD');
  const [maxPax, setMaxPax]           = useState('');
  const [category, setCategory]       = useState('');
  const [styles2, setStyles2]         = useState<string[]>([]);

  // Currency follows the trip's country, else the creator's own country (the
  // same rule the API applies), until the creator picks one themselves.
  const [currencyInfo, setCurrencyInfo] = useState<TripCurrencyDefaults | null>(null);
  const currencyChosen = useRef(false);

  useEffect(() => {
    Trips.getCurrencyDefaults()
      .then(setCurrencyInfo)
      .catch(() => { /* keep USD; the server applies the same defaults */ });
  }, []);

  useEffect(() => {
    if (!currencyInfo || currencyChosen.current) return;
    setCurrency(findCountry(currencyInfo, country)?.currency ?? currencyInfo.defaultCurrency);
  }, [currencyInfo, country]);

  const chooseCurrency = (c: string) => {
    currencyChosen.current = true;
    setCurrency(c);
  };

  // Selected, trip country's and creator's currency first, then common ones,
  // then every other supported currency.
  const userCurrency = currencyInfo?.countries.find((c) => c.code === currencyInfo.userCountry)?.currency;
  const suggested = Array.from(new Set(
    [currency, findCountry(currencyInfo, country)?.currency, userCurrency, ...FALLBACK_CURRENCIES]
      .filter((c): c is string => Boolean(c)),
  ));
  const currencyOptions = [...suggested, ...(currencyInfo?.currencies ?? []).filter((c) => !suggested.includes(c))];

  // Check if trip creator policy was accepted on mount
  useEffect(() => {
    checkPolicyAcceptance();
  }, []);

  const checkPolicyAcceptance = async () => {
    try {
      const accepted = await getTripPolicyAccepted();
      if (!accepted) {
        setShowPolicyModal(true);
      }
    } catch (error) {
      console.error('Error checking policy acceptance:', error);
      setShowPolicyModal(true);
    } finally {
      setPolicyLoading(false);
    }
  };

  const pickCoverImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission required', 'Please allow photo library access to add a cover image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      setCoverUri(result.assets[0].uri);
    }
  };

  const toggleStyle = (s: string) =>
    setStyles2((prev) => prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]);

  const handleCreate = async () => {
    // Check KYC verification before creating trip
    try {
      const kycStatus = await KYC.getStatus() as any;
      if (kycStatus?.status !== 'approved') {
        Alert.alert(
          'Identity Verification Required',
          'You must complete identity verification before creating a trip. This helps build trust in our community.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Verify Now', onPress: () => router.push('/kyc') },
          ]
        );
        return;
      }
    } catch {
      Alert.alert(
        'Identity Verification Required',
        'You must complete identity verification before creating a trip.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Verify Now', onPress: () => router.push('/kyc') },
        ]
      );
      return;
    }

    if (!title.trim()) {
      Alert.alert('Missing info', 'Please enter a trip title.');
      return;
    }
    if (!category) {
      Alert.alert('Missing info', 'Please select a category.');
      return;
    }
    if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      Alert.alert('Invalid date', 'Start date must be in YYYY-MM-DD format.');
      return;
    }
    if (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      Alert.alert('Invalid date', 'End date must be in YYYY-MM-DD format.');
      return;
    }

    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        locations: {
          address: {
            city: city.trim() || undefined,
            country: country.trim() || undefined,
          },
        },
        travelStyle: styles2.length > 0 ? styles2 : undefined,
      };
      if (startDate) payload.startDate = startDate;
      if (endDate)   payload.endDate   = endDate;
      // Always send the currency shown, so the trip uses exactly what the
      // creator saw (the country default or their own pick).
      const amount = budgetAmount && !isNaN(Number(budgetAmount)) ? Number(budgetAmount) : 0;
      payload.budget = { amount, currency };
      if (maxPax && !isNaN(Number(maxPax))) {
        payload.capacity = { max: Number(maxPax) };
      }

      const created = await Trips.create(payload);
      const tripId = (created as { _id?: string; trip?: { _id?: string } })?.trip?._id
        ?? (created as { _id?: string })._id;
      if (tripId && coverUri) {
        try { await Trips.addPhotos(tripId, coverUri); } catch {}
      }
      Alert.alert('Trip created!', 'Your trip has been posted.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Could not create trip. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  if (policyLoading) {
    return (
      <>
        <Stack.Screen options={{ title: 'Create Trip', headerShown: true }} />
        <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Create Trip', headerShown: true }} />

      {/* Trip Creator Policy Modal */}
      <TripCreationPolicyModal
        isOpen={showPolicyModal}
        onClose={() => router.back()}
        onEligibilityMet={() => setShowPolicyModal(false)}
      />

      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

          {/* Cover photo */}
          <TouchableOpacity
            style={styles.coverPicker}
            onPress={pickCoverImage}
            accessibilityLabel="Pick cover photo"
          >
            {coverUri ? (
              <Image source={{ uri: coverUri }} style={styles.coverImage} resizeMode="cover" />
            ) : (
              <View style={styles.coverPlaceholder}>
                <Ionicons name="image-outline" size={32} color={Colors.textLight} />
                <Text style={styles.coverPlaceholderText}>Add cover photo (optional)</Text>
              </View>
            )}
            {coverUri && (
              <View style={styles.coverEditBadge}>
                <Ionicons name="pencil" size={14} color={Colors.white} />
              </View>
            )}
          </TouchableOpacity>

          <View style={styles.field}>
            <Text style={styles.label}>Trip title *</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Backpacking through Vietnam"
              placeholderTextColor={Colors.textLight}
              maxLength={100}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Description</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              value={description}
              onChangeText={setDescription}
              placeholder="Tell potential companions about this trip…"
              placeholderTextColor={Colors.textLight}
              multiline
              numberOfLines={4}
              maxLength={1000}
            />
          </View>

          <Text style={styles.sectionLabel}>Category *</Text>
          <View style={styles.chipGrid}>
            {CATEGORIES.map((c) => (
              <TouchableOpacity
                key={c}
                onPress={() => setCategory(c)}
                style={[styles.chip, category === c && styles.chipActive]}
              >
                <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.sectionLabel}>Travel style</Text>
          <View style={styles.chipGrid}>
            {TRAVEL_STYLES.map((s) => (
              <TouchableOpacity
                key={s}
                onPress={() => toggleStyle(s)}
                style={[styles.chip, styles2.includes(s) && styles.chipActive]}
              >
                <Text style={[styles.chipText, styles2.includes(s) && styles.chipTextActive]}>{s}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.sectionLabel}>Destination</Text>
          <View style={styles.row}>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>City</Text>
              <TextInput
                style={styles.input}
                value={city}
                onChangeText={setCity}
                placeholder="Bangkok"
                placeholderTextColor={Colors.textLight}
              />
            </View>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>Country</Text>
              <TextInput
                style={styles.input}
                value={country}
                onChangeText={setCountry}
                placeholder="Thailand"
                placeholderTextColor={Colors.textLight}
              />
            </View>
          </View>

          <Text style={styles.sectionLabel}>Dates</Text>
          <View style={styles.row}>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>Start date</Text>
              <TouchableOpacity style={styles.dateBtn} onPress={() => setPickerOpen('start')}>
                <Ionicons name="calendar-outline" size={16} color={Colors.textMuted} />
                <Text style={[styles.dateBtnText, !startDate && styles.datePlaceholder]}>
                  {startDate || 'Pick date'}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>End date</Text>
              <TouchableOpacity style={styles.dateBtn} onPress={() => setPickerOpen('end')}>
                <Ionicons name="calendar-outline" size={16} color={Colors.textMuted} />
                <Text style={[styles.dateBtnText, !endDate && styles.datePlaceholder]}>
                  {endDate || 'Pick date'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <DatePickerModal
            visible={pickerOpen === 'start'}
            value={startDate ? new Date(startDate) : null}
            title="Start date"
            onCancel={() => setPickerOpen(null)}
            onConfirm={(d) => { setStartDate(formatDate(d)); setPickerOpen(null); }}
          />
          <DatePickerModal
            visible={pickerOpen === 'end'}
            value={endDate ? new Date(endDate) : null}
            title="End date"
            minimumDate={startDate ? new Date(startDate) : undefined}
            onCancel={() => setPickerOpen(null)}
            onConfirm={(d) => { setEndDate(formatDate(d)); setPickerOpen(null); }}
          />

          <Text style={styles.sectionLabel}>Budget (per person)</Text>
          <View style={styles.row}>
            <View style={[styles.field, { flex: 2 }]}>
              <Text style={styles.label}>Amount</Text>
              <TextInput
                style={styles.input}
                value={budgetAmount}
                onChangeText={setBudgetAmount}
                placeholder="2500"
                placeholderTextColor={Colors.textLight}
                keyboardType="numeric"
              />
            </View>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>Currency</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 2 }}>
                {currencyOptions.map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => chooseCurrency(c)}
                    accessibilityLabel={`Currency ${c}`}
                    style={[styles.currencyChip, currency === c && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, currency === c && styles.chipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Max participants</Text>
            <TextInput
              style={styles.input}
              value={maxPax}
              onChangeText={setMaxPax}
              placeholder="8"
              placeholderTextColor={Colors.textLight}
              keyboardType="numeric"
            />
          </View>

          <TouchableOpacity style={styles.submitBtn} onPress={handleCreate} disabled={loading}>
            {loading ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <>
                <Ionicons name="checkmark-circle-outline" size={18} color={Colors.white} />
                <Text style={styles.submitBtnText}>Create Trip</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.white },
  content: { padding: 20, paddingBottom: 40 },
  field: { marginBottom: 14 },
  label: { fontSize: 13, fontFamily: Fonts.bodySemiBold, color: Colors.textBody, marginBottom: 6 },
  input: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    fontFamily: Fonts.body,
    color: Colors.textDark,
    backgroundColor: Colors.bgInput,
  },
  textarea: { minHeight: 90, textAlignVertical: 'top' },
  sectionLabel: {
    fontSize: 14,
    fontFamily: Fonts.bodySemiBold,
    color: Colors.textBody,
    marginBottom: 10,
    marginTop: 8,
  },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 100,
    borderWidth: 1.5,
    borderColor: Colors.border,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primaryDark },
  chipText: { fontSize: 13, fontFamily: Fonts.body, color: Colors.textMuted },
  chipTextActive: { color: Colors.white, fontFamily: Fonts.bodySemiBold },
  currencyChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: Colors.border,
    marginRight: 6,
  },
  dateBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 11, backgroundColor: Colors.bgInput,
  },
  dateBtnText: { fontSize: 15, fontFamily: Fonts.body, color: Colors.textDark },
  datePlaceholder: { color: Colors.textLight },
  row: { flexDirection: 'row', gap: 10 },
  submitBtn: {
    marginTop: 16,
    backgroundColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnText: { fontSize: 16, fontFamily: Fonts.bodyBold, color: Colors.white },
  coverPicker: {
    height: 160,
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 20,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderStyle: 'dashed',
    position: 'relative',
  },
  coverImage: { width: '100%', height: '100%' },
  coverPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.bgInput,
  },
  coverPlaceholderText: { fontSize: 13, fontFamily: Fonts.body, color: Colors.textLight },
  coverEditBadge: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 16,
    padding: 6,
  },
});
