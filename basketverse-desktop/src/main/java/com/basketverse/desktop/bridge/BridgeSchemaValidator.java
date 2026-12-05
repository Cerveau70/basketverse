package com.basketverse.desktop.bridge;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Validation des messages du pont par le schéma partagé {@code contracts/bridge/bridge.schema.json}
 * (§8.2 : « messages JSON typés et versionnés, validés des deux côtés »).
 *
 * <p>Implémente le sous-ensemble de JSON Schema 2020-12 utilisé par le contrat. Tout mot-clé non
 * pris en charge fait échouer le chargement : une contrainte ajoutée au schéma ne peut jamais être
 * ignorée silencieusement côté Java.</p>
 */
public final class BridgeSchemaValidator {

    public static final String RESOURCE = "/bridge/bridge.schema.json";

    /** Mots-clés appliqués. */
    private static final Set<String> ASSERTIONS = Set.of("$ref", "type", "const", "enum", "required", "properties",
            "additionalProperties", "items", "maxItems", "minItems", "maxLength", "minLength", "pattern", "minimum",
            "maximum", "maxProperties", "allOf", "oneOf", "anyOf", "if", "then", "else");
    /** Mots-clés sans effet sur la validation. */
    private static final Set<String> ANNOTATIONS = Set.of("$schema", "$id", "$defs", "$comment", "title", "description", "default");

    private final JsonNode root;
    private final Map<String, Pattern> patterns = new ConcurrentHashMap<>();

    public BridgeSchemaValidator(JsonNode schema) {
        this.root = schema;
        checkKeywords(schema, "#");
    }

    public static BridgeSchemaValidator fromClasspath() {
        try (InputStream in = BridgeSchemaValidator.class.getResourceAsStream(RESOURCE)) {
            if (in == null) throw new IllegalStateException("Schéma du pont introuvable : " + RESOURCE);
            return new BridgeSchemaValidator(new ObjectMapper().readTree(in));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Valide {@code value} contre la définition {@code ref} (ex. {@code #/$defs/CommandMessage}, ou {@code #}). */
    public List<String> validate(JsonNode value, String ref) {
        List<String> errors = new ArrayList<>();
        check(value, resolve(ref), "", errors);
        return errors;
    }

    // ------------------------------------------------------------------ Validation

    private void check(JsonNode v, JsonNode s, String path, List<String> errors) {
        if (s == null || s.isMissingNode()) return;
        if (s.isBoolean()) {
            if (!s.asBoolean()) errors.add(at(path) + "valeur interdite");
            return;
        }
        if (s.has("$ref")) check(v, resolve(s.get("$ref").asText()), path, errors);
        if (s.has("type") && !typeMatches(v, s.get("type"))) {
            errors.add(at(path) + "type attendu " + s.get("type"));
            return;
        }
        if (s.has("const") && !equalJson(v, s.get("const"))) errors.add(at(path) + "valeur attendue " + s.get("const"));
        if (s.has("enum")) {
            boolean found = false;
            for (JsonNode e : s.get("enum")) found |= equalJson(v, e);
            if (!found) errors.add(at(path) + "valeur hors liste " + s.get("enum"));
        }
        if (v.isTextual()) {
            int len = v.asText().codePointCount(0, v.asText().length());
            if (s.has("maxLength") && len > s.get("maxLength").asInt()) errors.add(at(path) + "trop long");
            if (s.has("minLength") && len < s.get("minLength").asInt()) errors.add(at(path) + "trop court");
            if (s.has("pattern") && !pattern(s.get("pattern").asText()).matcher(v.asText()).find()) errors.add(at(path) + "format invalide");
        }
        if (v.isNumber()) {
            if (s.has("minimum") && v.asDouble() < s.get("minimum").asDouble()) errors.add(at(path) + "inférieur au minimum");
            if (s.has("maximum") && v.asDouble() > s.get("maximum").asDouble()) errors.add(at(path) + "supérieur au maximum");
        }
        if (v.isArray()) {
            if (s.has("maxItems") && v.size() > s.get("maxItems").asInt()) errors.add(at(path) + "trop d'éléments");
            if (s.has("minItems") && v.size() < s.get("minItems").asInt()) errors.add(at(path) + "pas assez d'éléments");
            if (s.has("items")) for (int i = 0; i < v.size(); i++) check(v.get(i), s.get("items"), path + "/" + i, errors);
        }
        if (v.isObject()) {
            if (s.has("maxProperties") && v.size() > s.get("maxProperties").asInt()) errors.add(at(path) + "trop de propriétés");
            if (s.has("required")) {
                for (JsonNode r : s.get("required")) if (!v.has(r.asText())) errors.add(at(path) + "propriété obligatoire absente : " + r.asText());
            }
            JsonNode props = s.path("properties");
            for (Iterator<Map.Entry<String, JsonNode>> it = v.fields(); it.hasNext(); ) {
                Map.Entry<String, JsonNode> f = it.next();
                String child = path + "/" + f.getKey();
                if (props.has(f.getKey())) {
                    check(f.getValue(), props.get(f.getKey()), child, errors);
                } else if (s.has("additionalProperties")) {
                    JsonNode extra = s.get("additionalProperties");
                    if (extra.isBoolean() && !extra.asBoolean()) errors.add(at(path) + "propriété non autorisée : " + sanitize(f.getKey()));
                    else if (extra.isObject()) check(f.getValue(), extra, child, errors);
                }
            }
        }
        if (s.has("allOf")) for (JsonNode sub : s.get("allOf")) check(v, sub, path, errors);
        if (s.has("anyOf")) {
            boolean any = false;
            for (JsonNode sub : s.get("anyOf")) any |= validate(v, sub).isEmpty();
            if (!any) errors.add(at(path) + "aucune variante ne correspond");
        }
        if (s.has("oneOf")) {
            int ok = 0;
            for (JsonNode sub : s.get("oneOf")) if (validate(v, sub).isEmpty()) ok++;
            if (ok != 1) errors.add(at(path) + (ok == 0 ? "aucune variante ne correspond" : "plusieurs variantes correspondent"));
        }
        if (s.has("if")) {
            boolean cond = validate(v, s.get("if")).isEmpty();
            if (cond && s.has("then")) check(v, s.get("then"), path, errors);
            if (!cond && s.has("else")) check(v, s.get("else"), path, errors);
        }
    }

    private List<String> validate(JsonNode v, JsonNode schema) {
        List<String> errors = new ArrayList<>();
        check(v, schema, "", errors);
        return errors;
    }

    private static boolean typeMatches(JsonNode v, JsonNode type) {
        if (type.isArray()) {
            for (JsonNode t : type) if (typeMatches(v, t)) return true;
            return false;
        }
        return switch (type.asText()) {
            case "object" -> v.isObject();
            case "array" -> v.isArray();
            case "string" -> v.isTextual();
            case "boolean" -> v.isBoolean();
            case "null" -> v.isNull();
            case "integer" -> v.isIntegralNumber() || (v.isNumber() && v.asDouble() == Math.rint(v.asDouble()));
            case "number" -> v.isNumber();
            default -> throw new IllegalStateException("Type JSON Schema inconnu : " + type);
        };
    }

    private static boolean equalJson(JsonNode a, JsonNode b) {
        if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue()) == 0;
        return a.equals(b);
    }

    private Pattern pattern(String regex) {
        return patterns.computeIfAbsent(regex, Pattern::compile);
    }

    private JsonNode resolve(String ref) {
        if ("#".equals(ref)) return root;
        if (!ref.startsWith("#/")) throw new IllegalStateException("Référence externe non prise en charge : " + ref);
        JsonNode n = root.at(ref.substring(1));
        if (n.isMissingNode()) throw new IllegalStateException("Référence introuvable : " + ref);
        return n;
    }

    private static String at(String path) {
        return (path.isEmpty() ? "/" : path) + " : ";
    }

    private static String sanitize(String s) {
        String clean = s.replaceAll("[^A-Za-z0-9._-]", "_");
        return clean.length() > 40 ? clean.substring(0, 40) : clean;
    }

    // ------------------------------------------------------------------ Contrôle du schéma

    private void checkKeywords(JsonNode s, String where) {
        if (!s.isObject()) return;
        for (Iterator<Map.Entry<String, JsonNode>> it = s.fields(); it.hasNext(); ) {
            Map.Entry<String, JsonNode> f = it.next();
            String k = f.getKey();
            if (!ASSERTIONS.contains(k) && !ANNOTATIONS.contains(k)) {
                throw new IllegalStateException("Mot-clé JSON Schema non pris en charge par le validateur Java : " + k + " (" + where + ")");
            }
            JsonNode v = f.getValue();
            switch (k) {
                case "properties", "$defs" -> v.fields().forEachRemaining(e -> checkKeywords(e.getValue(), where + "/" + k + "/" + e.getKey()));
                case "allOf", "oneOf", "anyOf" -> {
                    for (int i = 0; i < v.size(); i++) checkKeywords(v.get(i), where + "/" + k + "/" + i);
                }
                case "items", "additionalProperties", "if", "then", "else" -> checkKeywords(v, where + "/" + k);
                case "$ref" -> resolve(v.asText());
                case "pattern" -> pattern(v.asText());
                default -> { }
            }
        }
    }
}
