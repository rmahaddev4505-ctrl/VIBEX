import JSZip from 'jszip';

export interface AndroidModelProfile {
  id: string;
  label: string;
  filename: string;
  specialty: string;
  ramFootprintGb: number;
}

export const ANDROID_MODEL_CATALOG: AndroidModelProfile[] = [
  {
    id: 'gemma-4-e4b',
    label: 'Gemma 4 E4B (Flagship)',
    filename: 'gemma-4-E4B-it.litertlm',
    specialty: 'Top 100% free 4B on-device AI · QALR, VCAR, Quantum & casual chat (mmap)',
    ramFootprintGb: 2.3,
  },
  {
    id: 'phi-4-mini-reasoning',
    label: 'Phi-4-mini Reasoning',
    filename: 'phi-4-mini-reasoning.litertlm',
    specialty: 'Deep step-by-step QALR, VCAR, math proofs & physics',
    ramFootprintGb: 2.3,
  },
  {
    id: 'gemma-4-e2b',
    label: 'Gemma 4 E2B (Compact)',
    filename: 'gemma-4-E2B-it.litertlm',
    specialty: 'Ultra-fast lightweight offline model for tight RAM',
    ramFootprintGb: 1.9,
  },
];

export interface AndroidBuildConfig {
  packageName: string;
  appName: string;
  versionName: string;
  targetModelFile: string;
  expectedSha256: string;
  airGapped: boolean;
  biometricLock: boolean;
  flagSecure: boolean;
  roomSqlCipher: boolean;
  enableMultiModel: boolean;
  selectedModelIds: string[];
  minFreeRamMb: number;
  enableLocalRag: boolean;
  ragChunkSize: number;
  ragTopK: number;
  ramBudgetGb: number;
  watermarkText: string;
}

export interface GeneratedAndroidFile {
  path: string;
  language: 'kotlin' | 'xml' | 'bash' | 'text' | 'markdown' | 'json';
  summary: string;
  content: string;
}

export const DEFAULT_ANDROID_BUILD_CONFIG: AndroidBuildConfig = {
  packageName: 'com.mahaddev.vibex',
  appName: 'Vibex',
  versionName: '2.1.0',
  targetModelFile: 'gemma-4-E4B-it.litertlm',
  expectedSha256: '',
  airGapped: true,
  biometricLock: true,
  flagSecure: true,
  roomSqlCipher: true,
  enableMultiModel: true,
  selectedModelIds: ['gemma-4-e4b', 'phi-4-mini-reasoning', 'gemma-4-e2b'],
  minFreeRamMb: 2600,
  enableLocalRag: true,
  ragChunkSize: 480,
  ragTopK: 3,
  ramBudgetGb: 8,
  watermarkText: 'Vibex - created by Mahaddev',
};

function sanitizePackageName(pkg: string): string {
  const cleaned = pkg.trim().replace(/[^a-zA-Z0-9._]/g, '');
  return cleaned.includes('.') ? cleaned : 'com.mahaddev.vibex';
}

export function generateAndroidProjectFiles(rawConfig: AndroidBuildConfig): GeneratedAndroidFile[] {
  const pkg = sanitizePackageName(rawConfig.packageName);
  const pkgPath = pkg.replace(/\./g, '/');
  const safeWatermark = rawConfig.watermarkText.trim() || 'Vibex - created by Mahaddev';
  const safeModelFile = rawConfig.targetModelFile.trim() || 'gemma-4-E2B-it.litertlm';
  const shaLiteral = rawConfig.expectedSha256.trim()
    ? `"${rawConfig.expectedSha256.trim()}"`
    : 'null';

  const activeCatalog = ANDROID_MODEL_CATALOG.filter((m) =>
    rawConfig.selectedModelIds.includes(m.id)
  );
  const modelsToEmit = activeCatalog.length > 0 ? activeCatalog : [ANDROID_MODEL_CATALOG[0]];

  const settingsGradle = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "${rawConfig.appName || 'Vibex'}"
include(":app")
`;

  const rootGradle = `plugins {
    id("com.android.application") version "8.8.0" apply false
    id("org.jetbrains.kotlin.android") version "2.1.10" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.10" apply false
    id("com.google.devtools.ksp") version "2.1.10-1.0.29" apply false
}
`;

  const appGradle = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

android {
    namespace = "${pkg}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${pkg}"
        minSdk = 28
        targetSdk = 35
        versionCode = 2
        versionName = "${rawConfig.versionName || '2.0.0'}"

        ndk {
            abiFilters += listOf("arm64-v8a")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    buildFeatures {
        compose = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    // LiteRT-LM On-Device Multi-Model Engine optimized for ${rawConfig.ramBudgetGb} GB RAM Android phones
    implementation("com.google.ai.edge.litertlm:litertlm-android:0.19.1")

    // Encrypted Local Persistence & On-Device RAG: Room + SQLCipher + Keystore AES-256-GCM
    val roomVersion = "2.6.1"
    implementation("androidx.room:room-runtime:$roomVersion")
    implementation("androidx.room:room-ktx:$roomVersion")
    ksp("androidx.room:room-compiler:$roomVersion")
    implementation("net.zetetic:sqlcipher-android:4.6.1@aar")
    implementation("androidx.sqlite:sqlite-ktx:2.4.0")

    // Jetpack Compose Material 3
    implementation(platform("androidx.compose:compose-bom:2025.01.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")

    // Coroutines & Hardware Security
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
}
`;

  const internetLine = rawConfig.airGapped
    ? '    <!-- AIR-GAPPED BUILD: INTERNET PERMISSION INTENTIONALLY OMITTED -->'
    : '    <!-- HYBRID MODE ENABLED: INTERNET ALLOWED FOR OPTIONAL CLOUD ESCALATION -->\n    <uses-permission android:name="android.permission.INTERNET" />';

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

${internetLine}
    <uses-permission android:name="android.permission.USE_BIOMETRIC" />

    <application
        android:allowBackup="false"
        android:fullBackupContent="false"
        android:dataExtractionRules="@xml/data_extraction_rules"
        android:usesCleartextTraffic="false"
        android:largeHeap="true"
        android:label="${rawConfig.appName || 'Vibex'}"
        android:theme="@style/Theme.AppCompat.DayNight.NoActionBar">

        <uses-native-library android:name="libOpenCL.so" android:required="false" />
        <uses-native-library android:name="libOpenCL-car.so" android:required="false" />
        <uses-native-library android:name="libOpenCL-pixel.so" android:required="false" />

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

  const dataExtractionXml = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>
        <exclude domain="root" />
        <exclude domain="database" />
        <exclude domain="sharedpref" />
        <exclude domain="external" />
    </cloud-backup>
    <device-transfer>
        <exclude domain="root" />
    </device-transfer>
</data-extraction-rules>
`;

  const proguardRules = `# Keep LiteRT-LM and SQLCipher JNI bindings while obfuscating Vibex Kotlin logic
-keep class com.google.ai.edge.litertlm.** { *; }
-dontwarn com.google.ai.edge.litertlm.**
-keep class net.zetetic.** { *; }
-keep class net.sqlcipher.** { *; }
-dontwarn net.zetetic.**
-repackageclasses 'v'
-allowaccessmodification
`;

  const securityManagerKt = `package ${pkg}

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object SecurityManager {
    private const val KEY_ALIAS = "VibexMasterAES256Key"
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val VAULT_PREFS = "vibex_keystore_wrapped_prefs"
    private const val WRAPPED_SQLCIPHER_KEY = "wrapped_sqlcipher_passphrase"

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.let {
            return it.secretKey
        }

        val keyGenerator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            ANDROID_KEYSTORE
        )
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()

        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    fun encryptText(plainText: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val encrypted = cipher.doFinal(plainText.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(iv + encrypted, Base64.NO_WRAP)
    }

    fun decryptText(cipherText: String): String {
        val combined = Base64.decode(cipherText, Base64.NO_WRAP)
        val iv = combined.copyOfRange(0, 12)
        val encrypted = combined.copyOfRange(12, combined.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
        return String(cipher.doFinal(encrypted), Charsets.UTF_8)
    }

    fun getOrCreateDatabasePassphrase(context: Context): ByteArray {
        val prefs = context.getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE)
        val wrapped = prefs.getString(WRAPPED_SQLCIPHER_KEY, null)
        if (!wrapped.isNullOrBlank()) {
            val hexPassphrase = decryptText(wrapped)
            return hexPassphrase.toByteArray(Charsets.UTF_8)
        }

        val randomBytes = ByteArray(32)
        SecureRandom().nextBytes(randomBytes)
        val hexPassphrase = randomBytes.joinToString("") { "%02x".format(it) }
        val sealed = encryptText(hexPassphrase)
        prefs.edit().putString(WRAPPED_SQLCIPHER_KEY, sealed).apply()
        return hexPassphrase.toByteArray(Charsets.UTF_8)
    }

    fun verifyModelSha256(file: File, expectedHash: String?): Boolean {
        if (!file.exists()) return false
        if (expectedHash.isNullOrBlank()) return true
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(8192)
            var bytesRead: Int
            while (input.read(buffer).also { bytesRead = it } != -1) {
                digest.update(buffer, 0, bytesRead)
            }
        }
        val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
        return actualHash.equals(expectedHash, ignoreCase = true)
    }

    fun authenticateUser(
        activity: FragmentActivity,
        onSuccess: () -> Unit,
        onError: (String) -> Unit
    ) {
        val biometricManager = BiometricManager.from(activity)
        val authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL

        if (biometricManager.canAuthenticate(authenticators) != BiometricManager.BIOMETRIC_SUCCESS) {
            onSuccess()
            return
        }

        val executor = ContextCompat.getMainExecutor(activity)
        val prompt = BiometricPrompt(
            activity,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    onSuccess()
                }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    onError(errString.toString())
                }
            }
        )

        val promptInfo = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Vibex Secure Vault")
            .setSubtitle("Verify identity to unlock Room + SQLCipher + Multi-Model AI")
            .setAllowedAuthenticators(authenticators)
            .build()

        prompt.authenticate(promptInfo)
    }
}
`;

  const modelEntriesKt = modelsToEmit
    .map(
      (m, idx) => `        LocalModelSpec(
            id = "${m.id}",
            displayName = "${m.label}",
            fileName = "${idx === 0 ? safeModelFile : m.filename}",
            specialty = "${m.specialty}",
            estimatedRamMb = ${Math.round(m.ramFootprintGb * 1024)},
            expectedSha256 = ${idx === 0 ? shaLiteral : 'null'}
        )`
    )
    .join(',\n');

  const modelRegistryKt = `package ${pkg}

import android.app.ActivityManager
import android.content.Context
import java.io.File

data class LocalModelSpec(
    val id: String,
    val displayName: String,
    val fileName: String,
    val specialty: String,
    val estimatedRamMb: Int,
    val expectedSha256: String? = null
)

/**
 * Safe 8 GB RAM Multi-Model Registry.
 * Enforces single-resident inference (cleanly tears down previous LiteRT-LM weights
 * before loading another model) and verifies live available RAM before initialization.
 */
object ModelRegistry {
    const val MIN_FREE_RAM_MB: Long = ${rawConfig.minFreeRamMb}L

    val catalog: List<LocalModelSpec> = listOf(
${modelEntriesKt}
    )

    fun resolveModelFile(context: Context, spec: LocalModelSpec): File {
        return File(context.getExternalFilesDir(null), spec.fileName)
    }

    fun getAvailableRamMb(context: Context): Long {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val info = ActivityManager.MemoryInfo()
        am.getMemoryInfo(info)
        return info.availMem / (1024L * 1024L)
    }

    fun hasSafeMemoryHeadroom(context: Context, spec: LocalModelSpec): Boolean {
        val available = getAvailableRamMb(context)
        return available >= minOf(MIN_FREE_RAM_MB, spec.estimatedRamMb.toLong())
    }
}
`;

  const chatDatabaseEntitiesKt = `package ${pkg}.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(tableName = "chat_sessions")
data class ChatSessionEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "encrypted_title") val encryptedTitle: String,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "message_count") val messageCount: Int
)

@Entity(
    tableName = "chat_messages",
    foreignKeys = [
        ForeignKey(
            entity = ChatSessionEntity::class,
            parentColumns = ["id"],
            childColumns = ["session_id"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index(value = ["session_id"])]
)
data class ChatMessageEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    @ColumnInfo(name = "session_id") val sessionId: String,
    @ColumnInfo(name = "is_user") val isUser: Boolean,
    @ColumnInfo(name = "encrypted_content") val encryptedContent: String,
    @ColumnInfo(name = "timestamp") val timestamp: Long
)

@Entity(tableName = "knowledge_documents")
data class KnowledgeDocumentEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "encrypted_title") val encryptedTitle: String,
    @ColumnInfo(name = "chunk_count") val chunkCount: Int,
    @ColumnInfo(name = "created_at") val createdAt: Long
)

@Entity(
    tableName = "knowledge_chunks",
    foreignKeys = [
        ForeignKey(
            entity = KnowledgeDocumentEntity::class,
            parentColumns = ["id"],
            childColumns = ["document_id"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index(value = ["document_id"])]
)
data class KnowledgeChunkEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    @ColumnInfo(name = "document_id") val documentId: String,
    @ColumnInfo(name = "chunk_index") val chunkIndex: Int,
    @ColumnInfo(name = "encrypted_text") val encryptedText: String
)
`;

  const chatDaoKt = `package ${pkg}.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Dao
interface ChatDao {

    @Query("SELECT * FROM chat_sessions ORDER BY updated_at DESC")
    fun observeSessions(): Flow<List<ChatSessionEntity>>

    @Query("SELECT * FROM chat_messages WHERE session_id = :sessionId ORDER BY timestamp ASC, id ASC")
    suspend fun getMessagesForSession(sessionId: String): List<ChatMessageEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSession(session: ChatSessionEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMessages(messages: List<ChatMessageEntity>)

    @Query("DELETE FROM chat_messages WHERE session_id = :sessionId")
    suspend fun deleteMessagesForSession(sessionId: String)

    @Query("DELETE FROM chat_sessions WHERE id = :sessionId")
    suspend fun deleteSessionById(sessionId: String)

    @Query("DELETE FROM chat_sessions")
    suspend fun deleteAllSessions()

    @Transaction
    suspend fun replaceSessionWithMessages(
        session: ChatSessionEntity,
        messages: List<ChatMessageEntity>
    ) {
        upsertSession(session)
        deleteMessagesForSession(session.id)
        if (messages.isNotEmpty()) {
            insertMessages(messages)
        }
    }

    // --- Encrypted On-Device RAG Queries ---
    @Query("SELECT * FROM knowledge_documents ORDER BY created_at DESC")
    fun observeKnowledgeDocuments(): Flow<List<KnowledgeDocumentEntity>>

    @Query("SELECT * FROM knowledge_chunks")
    suspend fun getAllKnowledgeChunks(): List<KnowledgeChunkEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertKnowledgeDocument(doc: KnowledgeDocumentEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertKnowledgeChunks(chunks: List<KnowledgeChunkEntity>)

    @Query("DELETE FROM knowledge_documents WHERE id = :documentId")
    suspend fun deleteKnowledgeDocument(documentId: String)
}
`;

  const vibexDatabaseKt = `package ${pkg}.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import ${pkg}.SecurityManager
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory

@Database(
    entities = [
        ChatSessionEntity::class,
        ChatMessageEntity::class,
        KnowledgeDocumentEntity::class,
        KnowledgeChunkEntity::class
    ],
    version = 2,
    exportSchema = false
)
abstract class VibexDatabase : RoomDatabase() {
    abstract fun chatDao(): ChatDao

    companion object {
        private const val DB_NAME = "vibex_encrypted_vault.db"

        @Volatile
        private var INSTANCE: VibexDatabase? = null

        fun getInstance(context: Context): VibexDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: buildEncryptedDatabase(context.applicationContext).also {
                    INSTANCE = it
                }
            }
        }

        private fun buildEncryptedDatabase(context: Context): VibexDatabase {
            System.loadLibrary("sqlcipher")
            val passphrase = SecurityManager.getOrCreateDatabasePassphrase(context)
            val factory = SupportOpenHelperFactory(passphrase)

            return Room.databaseBuilder(
                context,
                VibexDatabase::class.java,
                DB_NAME
            )
                .openHelperFactory(factory)
                .fallbackToDestructiveMigration()
                .build()
                .also {
                    passphrase.fill(0)
                }
        }
    }
}
`;

  const localRagEngineKt = `package ${pkg}.data

import ${pkg}.SecurityManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.UUID
import kotlin.math.ln

data class RetrievedRagPassage(
    val documentId: String,
    val chunkIndex: Int,
    val text: String,
    val score: Double
)

/**
 * Lightweight, zero-extra-RAM encrypted On-Device RAG Engine.
 * Chunks local textbooks/notes, encrypts every chunk with SecurityManager AES-256-GCM
 * inside SQLCipher Room tables, and runs fast BM25 scoring during offline inference.
 */
class LocalRagEngine(
    private val dao: ChatDao,
    private val chunkSize: Int = ${rawConfig.ragChunkSize},
    private val chunkOverlap: Int = 80,
    private val defaultTopK: Int = ${rawConfig.ragTopK}
) {
    private val stopWords = setOf(
        "the", "and", "for", "with", "that", "this", "from", "what", "how",
        "why", "does", "are", "can", "you", "into", "about", "using", "when"
    )

    private fun tokenize(text: String): List<String> {
        return text.lowercase()
            .replace(Regex("[^a-z0-9_+|-]"), " ")
            .split(Regex("\\\\s+"))
            .filter { it.length >= 2 && it !in stopWords }
    }

    fun chunkText(rawText: String): List<String> {
        val clean = rawText.trim()
        if (clean.isEmpty()) return emptyList()
        val chunks = mutableListOf<String>()
        var start = 0
        while (start < clean.length) {
            val end = minOf(clean.length, start + chunkSize)
            chunks.add(clean.substring(start, end).trim())
            if (end >= clean.length) break
            start += maxOf(1, chunkSize - chunkOverlap)
        }
        return chunks
    }

    suspend fun indexDocument(title: String, rawContent: String): String = withContext(Dispatchers.IO) {
        val docId = UUID.randomUUID().toString()
        val chunks = chunkText(rawContent)
        val docEntity = KnowledgeDocumentEntity(
            id = docId,
            encryptedTitle = SecurityManager.encryptText(title),
            chunkCount = chunks.size,
            createdAt = System.currentTimeMillis()
        )
        val chunkEntities = chunks.mapIndexed { idx, chunk ->
            KnowledgeChunkEntity(
                documentId = docId,
                chunkIndex = idx,
                encryptedText = SecurityManager.encryptText(chunk)
            )
        }
        dao.upsertKnowledgeDocument(docEntity)
        dao.insertKnowledgeChunks(chunkEntities)
        docId
    }

    suspend fun retrieveTopPassages(query: String, topK: Int = defaultTopK): List<RetrievedRagPassage> =
        withContext(Dispatchers.IO) {
            val queryTerms = tokenize(query).distinct()
            if (queryTerms.isEmpty()) return@withContext emptyList()

            val encryptedRows = dao.getAllKnowledgeChunks()
            if (encryptedRows.isEmpty()) return@withContext emptyList()

            val decrypted = encryptedRows.mapNotNull { row ->
                runCatching {
                    val text = SecurityManager.decryptText(row.encryptedText)
                    Triple(row, text, tokenize(text))
                }.getOrNull()
            }

            val totalDocs = decrypted.size.toDouble()
            val avgLen = decrypted.map { it.third.size }.average().coerceAtLeast(1.0)
            val df = mutableMapOf<String, Int>()
            decrypted.forEach { (_, _, tokens) ->
                tokens.distinct().forEach { t -> df[t] = (df[t] ?: 0) + 1 }
            }

            val k1 = 1.5
            val b = 0.75

            decrypted.mapNotNull { (row, text, tokens) ->
                val tf = tokens.groupingBy { it }.eachCount()
                var score = 0.0
                for (term in queryTerms) {
                    val freq = tf[term] ?: 0
                    if (freq > 0) {
                        val docFreq = df[term] ?: 0
                        val idf = ln(1.0 + (totalDocs - docFreq + 0.5) / (docFreq + 0.5))
                        val denom = freq + k1 * (1.0 - b + b * (tokens.size / avgLen))
                        score += idf * ((freq * (k1 + 1.0)) / denom)
                    }
                }
                if (score > 0.25) {
                    RetrievedRagPassage(row.documentId, row.chunkIndex, text, score)
                } else null
            }
                .sortedByDescending { it.score }
                .take(topK)
        }

    fun buildGroundedPrompt(userPrompt: String, passages: List<RetrievedRagPassage>): String {
        if (passages.isEmpty()) return userPrompt
        val contextBlock = passages.mapIndexed { i, p ->
            "[Local Vault Source #\${i + 1}] \${p.text}"
        }.joinToString("\\n\\n")
        return """
            Use the verified encrypted local vault excerpts below when answering the user's question:

            $contextBlock

            User Question:
            $userPrompt
        """.trimIndent()
    }
}
`;

  const chatRepositoryKt = `package ${pkg}.data

import ${pkg}.ChatMessage
import ${pkg}.SecurityManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.util.UUID

data class DecryptedSessionSummary(
    val id: String,
    val title: String,
    val createdAt: Long,
    val updatedAt: Long,
    val messageCount: Int
)

class ChatRepository(private val dao: ChatDao) {

    fun observeSavedSessions(): Flow<List<DecryptedSessionSummary>> {
        return dao.observeSessions().map { entities ->
            entities.map { entity ->
                val decryptedTitle = runCatching {
                    SecurityManager.decryptText(entity.encryptedTitle)
                }.getOrDefault("Encrypted Quantum Session")

                DecryptedSessionSummary(
                    id = entity.id,
                    title = decryptedTitle,
                    createdAt = entity.createdAt,
                    updatedAt = entity.updatedAt,
                    messageCount = entity.messageCount
                )
            }
        }
    }

    suspend fun saveSession(
        sessionId: String = UUID.randomUUID().toString(),
        title: String,
        messages: List<ChatMessage>,
        createdAt: Long = System.currentTimeMillis()
    ): String = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val encryptedSession = ChatSessionEntity(
            id = sessionId,
            encryptedTitle = SecurityManager.encryptText(title.ifBlank { "Untitled Quantum Session" }),
            createdAt = createdAt,
            updatedAt = now,
            messageCount = messages.size
        )

        val encryptedMessages = messages.map { msg ->
            ChatMessageEntity(
                sessionId = sessionId,
                isUser = msg.isUser,
                encryptedContent = SecurityManager.encryptText(msg.content),
                timestamp = now
            )
        }

        dao.replaceSessionWithMessages(encryptedSession, encryptedMessages)
        sessionId
    }

    suspend fun loadSessionMessages(sessionId: String): List<ChatMessage> =
        withContext(Dispatchers.IO) {
            dao.getMessagesForSession(sessionId).map { entity ->
                ChatMessage(
                    id = entity.id,
                    isUser = entity.isUser,
                    content = SecurityManager.decryptText(entity.encryptedContent)
                )
            }
        }

    suspend fun deleteSession(sessionId: String) = withContext(Dispatchers.IO) {
        dao.deleteSessionById(sessionId)
    }
}
`;

  const vibexEngineKt = `package ${pkg}

import android.content.Context
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.LogSeverity
import ${pkg}.data.LocalRagEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext

/**
 * LiteRT-LM Multi-Model + Encrypted RAG Engine for ${rawConfig.ramBudgetGb} GB RAM Android phones.
 * Safely unloads active model weights before hot-swapping to another specialist model.
 */
class VibexEngine(
    private val context: Context,
    private val ragEngine: LocalRagEngine
) {
    private var engine: Engine? = null
    private var conversation: Conversation? = null
    var activeSpec: LocalModelSpec = ModelRegistry.catalog.first()
        private set

    companion object {
        const val MODEL_FILENAME = "${safeModelFile}"
        val EXPECTED_SHA256: String? = ${shaLiteral}

        private const val CASUAL_PREAMBLE = """
            You are Vibex, a super-smart, friendly 100% free offline AI created by Mahaddev.
            Chat naturally and casually about everyday life and personal questions, and solve
            complex QALR, VCAR, quantum physics, mathematics, and coding questions accurately.
        """

        private const val HYPER_FOCUS_PREAMBLE = """
            You are Vibex in HYPER-FOCUS MODE (created by Mahaddev). Zero small talk, zero filler,
            zero greetings. Solve QALR, VCAR, quantum physics, math, and technical problems directly
            with crisp, airtight steps and final verified answers.
        """
    }

    suspend fun loadModel(spec: LocalModelSpec = activeSpec): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            // Release prior model first to guarantee single-resident memory safety on 8 GB RAM
            close()

            val modelFile = ModelRegistry.resolveModelFile(context, spec)
            if (!modelFile.exists()) {
                throw IllegalStateException(
                    "Model '\${spec.displayName}' missing. Push '\${spec.fileName}' to: \${modelFile.absolutePath}"
                )
            }
            if (!ModelRegistry.hasSafeMemoryHeadroom(context, spec)) {
                val avail = ModelRegistry.getAvailableRamMb(context)
                throw IllegalStateException(
                    "Insufficient free RAM (\${avail} MB available) for \${spec.displayName} (needs ~\${spec.estimatedRamMb} MB)."
                )
            }
            if (!SecurityManager.verifyModelSha256(modelFile, spec.expectedSha256)) {
                throw SecurityException("SHA-256 tamper verification failed for \${spec.fileName}.")
            }

            Engine.setNativeMinLogSeverity(LogSeverity.ERROR)
            val newEngine = Engine(EngineConfig(modelPath = modelFile.absolutePath))
            newEngine.initialize()

            engine = newEngine
            conversation = newEngine.createConversation()
            activeSpec = spec
        }
    }

    fun askStream(
        userPrompt: String,
        isFirstTurn: Boolean,
        hyperFocusMode: Boolean = false,
        useLocalRag: Boolean = ${rawConfig.enableLocalRag}
    ): Flow<String> = flow {
        val conv = conversation ?: throw IllegalStateException("Local model not initialized.")

        val groundedPrompt = if (useLocalRag) {
            val passages = ragEngine.retrieveTopPassages(userPrompt)
            ragEngine.buildGroundedPrompt(userPrompt, passages)
        } else {
            userPrompt
        }

        val preamble = if (hyperFocusMode) HYPER_FOCUS_PREAMBLE else CASUAL_PREAMBLE
        val formattedPrompt = if (isFirstTurn) {
            "$preamble\\n\\n$groundedPrompt"
        } else {
            groundedPrompt
        }

        conv.sendMessageAsync(formattedPrompt).collect { chunk ->
            emit(chunk.toString())
        }
    }.flowOn(Dispatchers.IO)

    fun resetSession() {
        conversation?.close()
        conversation = engine?.createConversation()
    }

    fun close() {
        conversation?.close()
        engine?.close()
        conversation = null
        engine = null
    }
}
`;

  const flagSecureSnippet = rawConfig.flagSecure
    ? `        window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        )`
    : `        // FLAG_SECURE disabled by user build configuration`;

  const biometricInit = rawConfig.biometricLock
    ? `            var isUnlocked by remember { mutableStateOf(false) }
            var authError by remember { mutableStateOf<String?>(null) }

            LaunchedEffect(Unit) {
                SecurityManager.authenticateUser(
                    activity = this@MainActivity,
                    onSuccess = { isUnlocked = true },
                    onError = { authError = it }
                )
            }`
    : `            var isUnlocked by remember { mutableStateOf(true) }
            var authError by remember { mutableStateOf<String?>(null) }`;

  const mainActivityKt = `package ${pkg}

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.compose.setContent
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ${pkg}.data.ChatRepository
import ${pkg}.data.LocalRagEngine
import ${pkg}.data.VibexDatabase
import kotlinx.coroutines.launch
import java.util.UUID

private val PitchBlack = Color(0xFF050507)
private val SurfaceDark = Color(0xFF0D0F17)
private val NeonRed = Color(0xFFFF1744)
private val DeepRed = Color(0xFF5A0818)
private val ElectricBlue = Color(0xFF2979FF)
private val IceBlue = Color(0xFF60A5FA)
private val TextPrimary = Color(0xFFECEFF4)
private val TextMuted = Color(0xFF8A8F9E)

data class ChatMessage(
    val id: Long = System.nanoTime(),
    val isUser: Boolean,
    val content: String
)

class MainActivity : AppCompatActivity() {

    private lateinit var vibexEngine: VibexEngine
    private lateinit var chatRepository: ChatRepository
    private lateinit var ragEngine: LocalRagEngine

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

${flagSecureSnippet}

        val encryptedDb = VibexDatabase.getInstance(applicationContext)
        chatRepository = ChatRepository(encryptedDb.chatDao())
        ragEngine = LocalRagEngine(encryptedDb.chatDao())
        vibexEngine = VibexEngine(applicationContext, ragEngine)

        setContent {
${biometricInit}

            MaterialTheme(
                colorScheme = darkColorScheme(
                    background = PitchBlack,
                    surface = SurfaceDark,
                    primary = NeonRed,
                    secondary = ElectricBlue
                )
            ) {
                if (!isUnlocked) {
                    LockedScreen(
                        error = authError,
                        onRetry = {
                            authError = null
                            SecurityManager.authenticateUser(
                                activity = this@MainActivity,
                                onSuccess = { isUnlocked = true },
                                onError = { authError = it }
                            )
                        }
                    )
                } else {
                    VibexChatScreen(engine = vibexEngine, repository = chatRepository)
                }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        vibexEngine.close()
    }
}

@Composable
fun LockedScreen(error: String?, onRetry: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(PitchBlack),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(Icons.Default.Lock, contentDescription = "Locked", tint = NeonRed, modifier = Modifier.size(52.dp))
            Spacer(modifier = Modifier.height(16.dp))
            Text("Vibex Encrypted Vault", color = TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            if (error != null) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(text = error, color = NeonRed, fontSize = 13.sp)
            }
            Spacer(modifier = Modifier.height(20.dp))
            Button(onClick = onRetry, colors = ButtonDefaults.buttonColors(containerColor = NeonRed)) {
                Text("Unlock", color = PitchBlack, fontWeight = FontWeight.Bold)
            }
        }
        MahaddevWatermark(modifier = Modifier.align(Alignment.BottomEnd).padding(14.dp))
    }
}

@Composable
fun VibexChatScreen(engine: VibexEngine, repository: ChatRepository) {
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val drawerState = rememberDrawerState(DrawerValue.Closed)

    val savedSessions by repository.observeSavedSessions().collectAsState(initial = emptyList())
    var activeSessionId by remember { mutableStateOf(UUID.randomUUID().toString()) }
    var selectedModel by remember { mutableStateOf(ModelRegistry.catalog.first()) }
    var hyperFocusMode by remember { mutableStateOf(false) }
    var engineReady by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf("Loading \${selectedModel.displayName}...") }
    var inputText by remember { mutableStateOf("") }
    var isGenerating by remember { mutableStateOf(false) }
    var isFirstTurn by remember { mutableStateOf(true) }

    val messages = remember {
        mutableStateListOf<ChatMessage>()
    }

    LaunchedEffect(selectedModel) {
        engineReady = false
        statusText = "Switching to \${selectedModel.displayName}..."
        engine.loadModel(selectedModel)
            .onSuccess {
                engineReady = true
                statusText = "\${selectedModel.displayName} · 100% Free Offline"
            }
            .onFailure { err ->
                engineReady = false
                statusText = "Model unavailable"
                messages.add(ChatMessage(isUser = false, content = "Setup Required:\\n\${err.message}"))
            }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(drawerContainerColor = SurfaceDark, modifier = Modifier.width(300.dp)) {
                Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Encrypted Sessions", color = TextPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        IconButton(onClick = {
                            engine.resetSession()
                            activeSessionId = UUID.randomUUID().toString()
                            isFirstTurn = true
                            messages.clear()
                            scope.launch { drawerState.close() }
                        }) {
                            Icon(Icons.Default.Add, contentDescription = "New Session", tint = NeonRed)
                        }
                    }
                    Text("Room + SQLCipher · AES-256-GCM", color = IceBlue, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                    Spacer(modifier = Modifier.height(12.dp))
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(savedSessions, key = { it.id }) { session ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(if (session.id == activeSessionId) Color(0xFF1F0A10) else PitchBlack)
                                    .border(1.dp, if (session.id == activeSessionId) NeonRed else DeepRed, RoundedCornerShape(10.dp))
                                    .clickable {
                                        scope.launch {
                                            val loaded = repository.loadSessionMessages(session.id)
                                            activeSessionId = session.id
                                            messages.clear()
                                            messages.addAll(loaded)
                                            isFirstTurn = false
                                            drawerState.close()
                                        }
                                    }
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(session.title, color = TextPrimary, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text("\${session.messageCount} turns", color = TextMuted, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                                }
                                IconButton(onClick = {
                                    scope.launch { repository.deleteSession(session.id) }
                                }) {
                                    Icon(Icons.Default.Delete, contentDescription = "Delete Session", tint = NeonRed)
                                }
                            }
                        }
                    }
                }
            }
        }
    ) {
        Column(modifier = Modifier.fillMaxSize().background(PitchBlack).systemBarsPadding()) {
            // Top Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SurfaceDark)
                    .border(0.8.dp, ElectricBlue.copy(alpha = 0.45f))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { scope.launch { drawerState.open() } }) {
                        Icon(Icons.Default.History, contentDescription = "Saved Sessions", tint = NeonRed)
                    }
                    Column {
                        Text("${rawConfig.appName || 'Vibex'}", color = NeonRed, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 2.sp)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Shield, contentDescription = "Secure", tint = ElectricBlue, modifier = Modifier.size(12.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(statusText, color = IceBlue, fontSize = 10.sp, fontFamily = FontFamily.Monospace)
                        }
                    }
                }
                IconButton(onClick = {
                    scope.launch {
                        val title = messages.firstOrNull { it.isUser }?.content?.take(42) ?: "Vibex Session"
                        activeSessionId = repository.saveSession(activeSessionId, title, messages.toList())
                    }
                }) {
                    Icon(Icons.Default.Save, contentDescription = "Save Session", tint = IceBlue)
                }
            }

            // Multi-Model & Casual/Hyper-Focus Selector Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .background(PitchBlack)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (hyperFocusMode) NeonRed else ElectricBlue)
                        .clickable { hyperFocusMode = !hyperFocusMode }
                        .padding(horizontal = 10.dp, vertical = 6.dp)
                ) {
                    Text(
                        text = if (hyperFocusMode) "Hyper-Focus" else "Casual",
                        color = PitchBlack,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                }
                ModelRegistry.catalog.forEach { spec ->
                    val active = spec.id == selectedModel.id
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (active) Color(0xFF0A1A33) else SurfaceDark)
                            .border(1.dp, if (active) ElectricBlue else DeepRed, RoundedCornerShape(10.dp))
                            .clickable(enabled = !isGenerating) { selectedModel = spec }
                            .padding(horizontal = 10.dp, vertical = 6.dp)
                    ) {
                        Text(
                            text = spec.displayName,
                            color = if (active) IceBlue else TextPrimary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            }

            LazyColumn(
                state = listState,
                modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp),
                contentPadding = PaddingValues(top = 8.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(messages, key = { it.id }) { msg ->
                    MessageBubble(message = msg)
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedTextField(
                    value = inputText,
                    onValueChange = { inputText = it },
                    placeholder = { Text("Ask anything", color = TextMuted, fontSize = 14.sp) },
                    enabled = engineReady && !isGenerating,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = ElectricBlue,
                        unfocusedBorderColor = DeepRed,
                        cursorColor = ElectricBlue,
                        focusedTextColor = TextPrimary,
                        unfocusedTextColor = TextPrimary,
                        focusedContainerColor = SurfaceDark,
                        unfocusedContainerColor = SurfaceDark
                    ),
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.weight(1f)
                )
                Spacer(modifier = Modifier.width(8.dp))
                IconButton(
                    enabled = engineReady && !isGenerating && inputText.isNotBlank(),
                    onClick = {
                        val prompt = inputText.trim()
                        inputText = ""
                        isGenerating = true
                        messages.add(ChatMessage(isUser = true, content = prompt))
                        val replyIndex = messages.size
                        messages.add(ChatMessage(isUser = false, content = "▌"))

                        scope.launch {
                            val builder = StringBuilder()
                            try {
                                engine.askStream(prompt, isFirstTurn, hyperFocusMode).collect { token ->
                                    builder.append(token)
                                    messages[replyIndex] = messages[replyIndex].copy(content = builder.toString())
                                    listState.scrollToItem(messages.lastIndex)
                                }
                                isFirstTurn = false
                                val title = messages.firstOrNull { it.isUser }?.content?.take(42) ?: prompt.take(42)
                                activeSessionId = repository.saveSession(activeSessionId, title, messages.toList())
                            } catch (e: Exception) {
                                messages[replyIndex] = messages[replyIndex].copy(content = "Error: \${e.localizedMessage}")
                            } finally {
                                isGenerating = false
                            }
                        }
                    },
                    modifier = Modifier
                        .size(50.dp)
                        .clip(RoundedCornerShape(24.dp))
                        .background(Brush.linearGradient(listOf(NeonRed, ElectricBlue)))
                ) {
                    Icon(Icons.Default.Send, contentDescription = "Send", tint = TextPrimary)
                }
            }

            // Dedicated bottom-right signature bar (zero overlap)
            Row(
                modifier = Modifier.fillMaxWidth().padding(end = 12.dp, bottom = 6.dp),
                horizontalArrangement = Arrangement.End
            ) {
                MahaddevWatermark()
            }
        }
    }
}

@Composable
fun MessageBubble(message: ChatMessage) {
    val alignment = if (message.isUser) Alignment.End else Alignment.Start
    val borderColor = if (message.isUser) NeonRed else ElectricBlue.copy(alpha = 0.6f)
    val bgColor = if (message.isUser) Color(0xFF1A070B) else SurfaceDark
    Column(modifier = Modifier.fillMaxWidth(), horizontalAlignment = alignment) {
        Box(
            modifier = Modifier
                .widthIn(max = 310.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(bgColor)
                .border(1.dp, borderColor, RoundedCornerShape(16.dp))
                .padding(12.dp)
        ) {
            Text(text = message.content, color = TextPrimary, fontSize = 14.sp, lineHeight = 20.sp)
        }
    }
}

@Composable
fun MahaddevWatermark(modifier: Modifier = Modifier) {
    Text(
        text = "${safeWatermark}",
        color = NeonRed.copy(alpha = 0.92f),
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        fontFamily = FontFamily.Monospace,
        modifier = modifier
    )
}
`;

  const adbPushCommands = modelsToEmit
    .map(
      (m, idx) =>
        `  adb push ${idx === 0 ? safeModelFile : m.filename} /sdcard/Android/data/${pkg}/files/${idx === 0 ? safeModelFile : m.filename}`
    )
    .join('\n');

  const buildScriptSh = `#!/usr/bin/env bash
set -euo pipefail

echo "Building Vibex v${rawConfig.versionName} Release APK (Multi-Model LiteRT-LM + SQLCipher RAG) for ${pkg}..."
./gradlew assembleRelease

echo "Build complete. Install APK and push specialist .litertlm weights:"
echo "  adb install -r app/build/outputs/apk/release/app-release.apk"
${adbPushCommands}
`;

  const readmeMd = `# ${rawConfig.appName || 'Vibex'} v${rawConfig.versionName} — Android Multi-Model + Encrypted RAG Project

Configured for **${rawConfig.ramBudgetGb} GB RAM** smartphones with single-resident LiteRT-LM multi-model hot-swapping, memory headroom guards (\`${rawConfig.minFreeRamMb} MB\`), and Room + SQLCipher + AES-256-GCM encrypted on-device RAG.

## Included Offline Specialist Models
${modelsToEmit.map((m, idx) => `- **${m.label}** (\`${idx === 0 ? safeModelFile : m.filename}\`, ~${m.ramFootprintGb} GB RAM) — ${m.specialty}`).join('\n')}

## Encrypted Local Database & On-Device RAG
- **Chat History:** \`chat_sessions\` & \`chat_messages\` inside SQLCipher 4.6.1 with field-level \`SecurityManager.encryptText\` (AES-256-GCM).
- **Encrypted RAG:** \`knowledge_documents\` & \`knowledge_chunks\` (chunk size ${rawConfig.ragChunkSize}, top-K = ${rawConfig.ragTopK}) retrieved via zero-overhead BM25 scoring.
- **Watermark:** \`${safeWatermark}\` pinned cleanly to bottom-right corner.
`;

  const localApiManifestJson = JSON.stringify(
    {
      name: `${rawConfig.appName || 'Vibex'} Local On-Device AI API`,
      version: rawConfig.versionName || '2.1.0',
      cost: '100% Free (Zero Subscription / Zero Cloud Keys Required)',
      targetApkSizeMb: '18-24 MB (weights sideloaded via LiteRT-LM mmap)',
      runtime: 'com.google.ai.edge.litertlm:litertlm-android:0.19.1',
      theme: {
        background: '#050507',
        primary: '#FF1744',
        secondary: '#2979FF',
        watermark: safeWatermark,
      },
      chatModes: ['casual', 'hyper-focus'],
      supportedDomains: ['QALR', 'VCAR', 'Quantum Physics', 'Linear Algebra', 'Calculus', 'Everyday Chat'],
      models: modelsToEmit.map((m, idx) => ({
        id: m.id,
        label: m.label,
        fileName: idx === 0 ? safeModelFile : m.filename,
        ramFootprintGb: m.ramFootprintGb,
        specialty: m.specialty,
        freeOffline: true,
      })),
      endpoints: {
        webLocalProxy: '/api/chat',
        androidOnDeviceStream: `${pkg}.VibexEngine#askStream(userPrompt, isFirstTurn, hyperFocusMode, useLocalRag)`,
        encryptedStorage: 'Room + SQLCipher 4.6.1 + Android Keystore AES-256-GCM',
      },
    },
    null,
    2
  );

  return [
    { path: 'settings.gradle.kts', language: 'kotlin', summary: 'Gradle root settings', content: settingsGradle },
    { path: 'build.gradle.kts', language: 'kotlin', summary: 'Top-level Gradle + KSP plugins', content: rootGradle },
    { path: 'app/build.gradle.kts', language: 'kotlin', summary: 'LiteRT-LM, Room + SQLCipher, Compose, Biometric & R8 compact APK config', content: appGradle },
    { path: 'app/proguard-rules.pro', language: 'text', summary: 'R8 / ProGuard rules preserving LiteRT-LM & SQLCipher JNI', content: proguardRules },
    { path: 'app/src/main/AndroidManifest.xml', language: 'xml', summary: rawConfig.airGapped ? 'Air-gapped manifest (zero INTERNET permission)' : 'Hybrid manifest (INTERNET enabled)', content: manifestXml },
    { path: 'app/src/main/res/xml/data_extraction_rules.xml', language: 'xml', summary: 'Blocks cloud backup and device transfer extraction', content: dataExtractionXml },
    { path: `app/src/main/java/${pkgPath}/SecurityManager.kt`, language: 'kotlin', summary: 'Android Keystore AES-256-GCM + wrapped SQLCipher passphrase + BiometricPrompt', content: securityManagerKt },
    { path: `app/src/main/java/${pkgPath}/ModelRegistry.kt`, language: 'kotlin', summary: '8 GB RAM multi-model catalog & ActivityManager free-RAM guard', content: modelRegistryKt },
    { path: `app/src/main/java/${pkgPath}/data/ChatDatabaseEntities.kt`, language: 'kotlin', summary: 'Room @Entity tables for encrypted chat sessions + RAG knowledge chunks', content: chatDatabaseEntitiesKt },
    { path: `app/src/main/java/${pkgPath}/data/ChatDao.kt`, language: 'kotlin', summary: 'Room DAO for encrypted sessions & RAG document chunks', content: chatDaoKt },
    { path: `app/src/main/java/${pkgPath}/data/VibexDatabase.kt`, language: 'kotlin', summary: 'SQLCipher SupportOpenHelperFactory Room database (v2)', content: vibexDatabaseKt },
    { path: `app/src/main/java/${pkgPath}/data/LocalRagEngine.kt`, language: 'kotlin', summary: 'Encrypted BM25 chunker & retriever for offline RAG prompts', content: localRagEngineKt },
    { path: `app/src/main/java/${pkgPath}/data/ChatRepository.kt`, language: 'kotlin', summary: 'AES-256-GCM session save/list/load/delete repository', content: chatRepositoryKt },
    { path: `app/src/main/java/${pkgPath}/VibexEngine.kt`, language: 'kotlin', summary: 'Hot-swappable LiteRT-LM multi-model inference + Casual/Hyper-Focus + RAG', content: vibexEngineKt },
    { path: `app/src/main/java/${pkgPath}/MainActivity.kt`, language: 'kotlin', summary: 'Black/Red/Blue Compose UI with Ask anything bar, Focus toggle & Mahaddev watermark', content: mainActivityKt },
    { path: 'vibex-local-api.json', language: 'json', summary: '100% Free Local Model & On-Device API Manifest', content: localApiManifestJson },
    { path: 'build_apk.sh', language: 'bash', summary: 'CLI compact release APK build & multi-model ADB push script', content: buildScriptSh },
    { path: 'README.md', language: 'markdown', summary: 'Compact APK signing, 100% free Gemma 4 E4B/Phi-4-mini setup & RAG guide', content: readmeMd },
  ];
}

export async function buildAndroidProjectZip(config: AndroidBuildConfig): Promise<Blob> {
  const zip = new JSZip();
  const root = zip.folder('Vibex-Android-APK-Project');
  if (!root) {
    throw new Error('Failed to initialize ZIP archive.');
  }
  const files = generateAndroidProjectFiles(config);
  for (const file of files) {
    root.file(file.path, file.content);
  }
  return zip.generateAsync({ type: 'blob' });
}
