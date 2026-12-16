package ru.citysim.api.web;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import ru.citysim.api.core.RunManager;
import ru.citysim.model.json.JsonWriter;

/** Ошибки API в JSON: {"error": "..."}. */
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(RunManager.NotFoundException.class)
    public ResponseEntity<String> notFound(RunManager.NotFoundException e) {
        return error(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<String> badRequest(IllegalArgumentException e) {
        return error(HttpStatus.BAD_REQUEST, e.getMessage());
    }

    @ExceptionHandler({MissingServletRequestParameterException.class, MethodArgumentTypeMismatchException.class,
        HttpMessageNotReadableException.class})
    public ResponseEntity<String> badParams(Exception e) {
        return error(HttpStatus.BAD_REQUEST, "Неверный запрос: " + e.getMessage());
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<String> noResource(NoResourceFoundException e) {
        return error(HttpStatus.NOT_FOUND, "Нет такого адреса");
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<String> other(Exception e) {
        LOG.error("Ошибка API", e);
        return error(HttpStatus.INTERNAL_SERVER_ERROR, "Внутренняя ошибка: " + e.getMessage());
    }

    private static ResponseEntity<String> error(HttpStatus status, String message) {
        String body = new JsonWriter(256).beginObject().field("error", message).field("status", status.value())
                .endObject().toString();
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(body);
    }
}
